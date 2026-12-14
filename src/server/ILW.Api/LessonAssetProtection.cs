using System.Buffers.Binary;
using System.Globalization;
using System.IO.Compression;
using System.Security.Cryptography;
using System.Text;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.Extensions.Caching.Memory;

internal sealed record LessonAccessGrant(string AssetTicket, string AssetKey);

internal sealed record ValidatedLessonTicket(
    string WorkspaceId,
    long ExpiresUnixSeconds,
    byte[] AssetKey,
    IReadOnlySet<(string Id, int Version)> AllowedLessons)
{
    public bool Allows(string lessonId, string versionFolder) =>
        versionFolder.Length > 1 &&
        versionFolder[0] == 'v' &&
        int.TryParse(versionFolder.AsSpan(1), NumberStyles.None, CultureInfo.InvariantCulture, out var version) &&
        AllowedLessons.Contains((lessonId, version));
}

internal sealed class LessonAssetProtection(IDataProtectionProvider dataProtection) : IDisposable
{
    private const byte TicketFormatVersion = 1;
    private const int KeyLength = 16;
    private const int NonceLength = 12;
    private const int TagLength = 16;
    private const int HeaderLength = 4;
    private const long MaxJsonBytes = 4 * 1024 * 1024;
    private static readonly TimeSpan DefaultLifetime = TimeSpan.FromHours(12);
    private static readonly byte[] Magic = "ILW1"u8.ToArray();

    private readonly IDataProtector protector = dataProtection.CreateProtector("ILW.LessonAssetTicket.v1");
    private readonly MemoryCache compressedCache = new(new MemoryCacheOptions { SizeLimit = 512 });

    public LessonAccessGrant Issue(string workspaceId, IReadOnlyList<LessonReference> documents, TimeSpan? lifetime = null)
    {
        var expires = DateTimeOffset.UtcNow.Add(lifetime ?? DefaultLifetime).ToUnixTimeSeconds();
        var assetKey = RandomNumberGenerator.GetBytes(KeyLength);
        var scope = string.Join(
            ",",
            documents
                .Select(doc => string.Create(CultureInfo.InvariantCulture, $"{doc.Id}:{doc.Version}"))
                .Distinct(StringComparer.Ordinal));
        var metaBytes = Encoding.UTF8.GetBytes($"{workspaceId}\n{scope}");
        var payload = new byte[1 + 8 + KeyLength + metaBytes.Length];
        payload[0] = TicketFormatVersion;
        BinaryPrimitives.WriteInt64LittleEndian(payload.AsSpan(1, 8), expires);
        assetKey.CopyTo(payload.AsSpan(9, KeyLength));
        metaBytes.CopyTo(payload.AsSpan(25));

        var protectedBytes = protector.Protect(payload);
        return new LessonAccessGrant(
            WebEncoders.Base64UrlEncode(protectedBytes),
            WebEncoders.Base64UrlEncode(assetKey));
    }

    public bool TryValidate(string? rawTicket, out ValidatedLessonTicket ticket)
    {
        ticket = default!;
        if (string.IsNullOrWhiteSpace(rawTicket) || rawTicket.Length > 4096)
            return false;

        try
        {
            var protectedBytes = WebEncoders.Base64UrlDecode(rawTicket.Trim());
            var payload = protector.Unprotect(protectedBytes);
            if (payload.Length < 26 || payload[0] != TicketFormatVersion)
                return false;

            var expires = BinaryPrimitives.ReadInt64LittleEndian(payload.AsSpan(1, 8));
            if (DateTimeOffset.UtcNow.ToUnixTimeSeconds() > expires)
                return false;

            var assetKey = payload.AsSpan(9, KeyLength).ToArray();
            var meta = Encoding.UTF8.GetString(payload.AsSpan(25));
            var newline = meta.IndexOf('\n');
            if (newline <= 0)
                return false;

            var workspaceId = meta[..newline];
            var allowed = new HashSet<(string Id, int Version)>();
            var scopeSpan = meta.AsSpan(newline + 1);
            if (!scopeSpan.IsEmpty)
            {
                foreach (var range in scopeSpan.Split(','))
                {
                    var item = scopeSpan[range];
                    var colon = item.LastIndexOf(':');
                    if (colon <= 0 || colon >= item.Length - 1)
                        return false;
                    var id = item[..colon].ToString();
                    if (!int.TryParse(item[(colon + 1)..], NumberStyles.None, CultureInfo.InvariantCulture, out var ver))
                        return false;
                    allowed.Add((id, ver));
                }
            }

            ticket = new ValidatedLessonTicket(workspaceId, expires, assetKey, allowed);
            return true;
        }
        catch (Exception error) when (error is CryptographicException or FormatException or ArgumentException)
        {
            return false;
        }
    }

    public async Task<byte[]> EncryptJsonFileAsync(
        FileInfo file,
        string relativeAssetPath,
        ReadOnlyMemory<byte> assetKey,
        CancellationToken cancellationToken)
    {
        var deflated = await GetDeflatedAsync(file, cancellationToken);
        var envelope = new byte[HeaderLength + NonceLength + deflated.Length + TagLength];
        Magic.CopyTo(envelope, 0);
        var nonce = envelope.AsSpan(HeaderLength, NonceLength);
        RandomNumberGenerator.Fill(nonce);
        var ciphertext = envelope.AsSpan(HeaderLength + NonceLength, deflated.Length);
        var tag = envelope.AsSpan(HeaderLength + NonceLength + deflated.Length, TagLength);
        var aad = Encoding.UTF8.GetBytes(relativeAssetPath);

        using var aes = new AesGcm(assetKey.Span, TagLength);
        aes.Encrypt(nonce, deflated, ciphertext, tag, aad);
        return envelope;
    }

    private async Task<byte[]> GetDeflatedAsync(FileInfo file, CancellationToken cancellationToken)
    {
        var cacheKey = (file.FullName, file.LastWriteTimeUtc.Ticks, file.Length);
        if (compressedCache.TryGetValue<byte[]>(cacheKey, out var cached) && cached is not null)
            return cached;

        if (file.Length > MaxJsonBytes)
            throw new InvalidDataException("Lesson JSON asset exceeds maximum size.");

        var plain = await File.ReadAllBytesAsync(file.FullName, cancellationToken);
        using var output = new MemoryStream(Math.Max(256, plain.Length / 2));
        using (var deflate = new DeflateStream(output, CompressionLevel.Optimal, leaveOpen: true))
            deflate.Write(plain, 0, plain.Length);
        var compressed = output.ToArray();

        compressedCache.Set(cacheKey, compressed, new MemoryCacheEntryOptions
        {
            Size = 1,
            SlidingExpiration = TimeSpan.FromMinutes(30),
        });
        return compressed;
    }

    public void Dispose() => compressedCache.Dispose();
}
