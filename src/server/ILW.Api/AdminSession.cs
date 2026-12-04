using System.Security.Claims;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Authorization;

internal static class AdminSession
{
    public const string Policy = "admin";
    private const string Scheme = CookieAuthenticationDefaults.AuthenticationScheme;
    private const string SignedOutCookie = "ilw.account.signed-out";
    private static readonly TimeSpan IdleTimeout = TimeSpan.FromDays(365);

    public static void Add(WebApplicationBuilder builder)
    {
        builder.Services.AddAuthentication(Scheme).AddCookie(options =>
        {
            options.Cookie.Name = "ilw.account";
            options.Cookie.HttpOnly = true;
            options.Cookie.SameSite = SameSiteMode.Strict;
            options.Cookie.SecurePolicy = builder.Environment.IsDevelopment()
                ? CookieSecurePolicy.SameAsRequest : CookieSecurePolicy.Always;
            options.ExpireTimeSpan = IdleTimeout;
            options.SlidingExpiration = true;
            options.Events.OnCheckSlidingExpiration = context =>
            {
                context.ShouldRenew = !WasSignedOut(context.HttpContext, context.Principal) &&
                    context.HttpContext.GetEndpoint()?.Metadata.GetMetadata<IAuthorizeData>() is not null;
                return Task.CompletedTask;
            };
            options.Events.OnValidatePrincipal = context =>
            {
                if (WasSignedOut(context.HttpContext, context.Principal)) context.RejectPrincipal();
                return Task.CompletedTask;
            };
            options.Events.OnRedirectToLogin = context =>
            {
                context.Response.StatusCode = StatusCodes.Status401Unauthorized;
                return Task.CompletedTask;
            };
            options.Events.OnRedirectToAccessDenied = context =>
            {
                context.Response.StatusCode = StatusCodes.Status403Forbidden;
                return Task.CompletedTask;
            };
        });
        builder.Services.AddAuthorizationBuilder().AddPolicy(Policy, policy => policy.RequireRole("admin"));
    }

    public static Task SignInAsync(HttpContext context, Account account)
    {
        var identity = new ClaimsIdentity(
            [
                new(ClaimTypes.NameIdentifier, account.Id.ToString("D")),
                new(ClaimTypes.Name, account.Username),
                new(ClaimTypes.Role, account.Role),
                new(ClaimTypes.Sid, Guid.NewGuid().ToString("N"))
            ], Scheme);
        return context.SignInAsync(Scheme, new ClaimsPrincipal(identity),
            new AuthenticationProperties { IsPersistent = true });
    }

    public static Task SignOutAsync(HttpContext context)
    {
        if (context.User.Identity?.IsAuthenticated == true)
        {
            // In-flight requests may still write a renewed cookie for this session.
            context.Response.Cookies.Append(SignedOutCookie, SessionId(context.User),
                new CookieOptions
                {
                    HttpOnly = true,
                    Secure = context.Request.IsHttps,
                    SameSite = SameSiteMode.Strict,
                    Expires = DateTimeOffset.UtcNow.Add(IdleTimeout),
                    Path = "/"
                });
        }
        return context.SignOutAsync(Scheme);
    }

    private static bool WasSignedOut(HttpContext context, ClaimsPrincipal? principal) =>
        context.Request.Cookies[SignedOutCookie] == SessionId(principal);

    private static string SessionId(ClaimsPrincipal? principal) =>
        principal?.FindFirstValue(ClaimTypes.Sid) ?? "legacy";
}
