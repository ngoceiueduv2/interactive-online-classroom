internal sealed class RecordingPolicy(IConfiguration configuration)
{
    public const string Mime = "video/webm";
    public bool LegacyLocal => configuration.GetValue<bool>("Recording:LegacyLocalFileSaveEnabled");
    public bool AutoStart => configuration.GetValue("Recording:AutoStartOnTeacherJoin", true);
    public bool AllowTeacherActivation => Enabled && configuration.GetValue("Recording:AllowTeacherActivation", true);
    public bool EnableOnNewWorkspaces => Enabled && configuration.GetValue<bool>("Recording:EnableOnNewWorkspaces");
    public int MergeMinutes => Math.Clamp(configuration.GetValue("Recording:SessionMergeGapMinutes", 10), 1, 30);
    public int RetentionDays => Math.Clamp(configuration.GetValue("Recording:RetentionDays", 30), 1, 30);
    public int FinalizeIdleSeconds => Math.Clamp(configuration.GetValue("Recording:FinalizeIdleSeconds", 90), 25, 300);
    public const int CloseGraceSeconds = 12;
    public int MaxParts => Math.Clamp(configuration.GetValue("Recording:MaxSessionSegments", 240), 1, 250);
    public int MaxDailyParts => Math.Clamp(configuration.GetValue("Recording:MaxDailySegments", 1920), MaxParts, 2400);
    public long MaxBytes => Math.Clamp(configuration.GetValue("Recording:MaxSegmentMegabytes", 600), 8, 600) * 1_048_576L;
    public long MaxSessionBytes => Math.Clamp(configuration.GetValue("Recording:MaxSessionMegabytes", 800), 8, 800) * 1_048_576L;
    public string? ClientId => configuration["Recording:GoogleDrive:ClientId"];
    public string? ClientSecret => configuration["Recording:GoogleDrive:ClientSecret"];
    public string? RefreshToken => configuration["Recording:GoogleDrive:RefreshToken"];
    public string? RootFolder => configuration["Recording:GoogleDrive:RootFolderId"];
    public string? Origin => configuration["Recording:PublicOrigin"];
    public bool Enabled => !LegacyLocal &&
        configuration.GetValue("Recording:Mode", "google_drive") is "google_drive" &&
        Uri.TryCreate(Origin, UriKind.Absolute, out var origin) &&
        (origin.Scheme == "https" || (origin.Scheme == "http" && origin.IsLoopback)) &&
        origin.GetLeftPart(UriPartial.Authority) == Origin &&
        new[] { ClientId, ClientSecret, RefreshToken, RootFolder }.All(value => !string.IsNullOrWhiteSpace(value));
}
