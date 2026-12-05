using System.Net;
using System.Net.Http.Json;
using System.Text.Json;

var options = new Dictionary<string, string?>
{
    ["Tutor:Gemini:Mode"] = "server",
    ["Tutor:Gemini:ServerKey"] = "synthetic-test-key",
    ["Tutor:Gemini:Models:0"] = "gemini-synthetic-one",
    ["Tutor:Gemini:Models:1"] = "gemini-synthetic-two",
};
var settings = new ConfigurationBuilder().AddInMemoryCollection(options).Build();
using var handler = new SyntheticGemini();
using var http = new HttpClient(handler);
var provider = new TutorProvider(settings, http);
var prompt = TutorProvider.BuildPrompt("grammar", "There is a lamp by the window.");
Ensure(provider.Availability("server").Mode == "authored", "cloud must start disabled");
Ensure(await provider.AskAsync(prompt, default) is null && handler.Calls == 0, "disabled provider made a network request");
settings["Tutor:Gemini:AdultOnlyDeployment"] = "true";
var result = await provider.AskAsync(prompt, default);
Ensure(result?.ReplyVi == "Câu mẫu nói về một vật." && handler.Calls == 2, "fallback did not return structured feedback");
handler.Invalid = true;
Ensure(await provider.AskAsync(prompt, default) is null, "malformed response was accepted");
Console.WriteLine("PASS: server Tutor disabled by default, synthetic quota fallback, credential header and response validation.");

static void Ensure(bool condition, string message)
{
    if (!condition) throw new InvalidOperationException(message);
}

sealed class SyntheticGemini : HttpMessageHandler
{
    public int Calls { get; private set; }
    public bool Invalid { get; set; }

    protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
    {
        Calls++;
        if (request.RequestUri?.Host != "generativelanguage.googleapis.com" ||
            !request.Headers.TryGetValues("x-goog-api-key", out var keys) || keys.Single() != "synthetic-test-key" ||
            request.RequestUri.Query.Length != 0)
            throw new InvalidOperationException("Wrong provider or credential transport.");
        var payload = await request.Content!.ReadFromJsonAsync<JsonElement>(cancellationToken);
        if (!payload.GetProperty("generationConfig").TryGetProperty("responseSchema", out _))
            throw new InvalidOperationException("Missing structured response schema.");
        if (Calls == 1) return new(HttpStatusCode.TooManyRequests);
        var text = Invalid ? """{"replyVi":"incomplete"}""" :
            """{"replyVi":"Câu mẫu nói về một vật.","exampleEn":"There is a cup.","nextStepVi":"Hãy đặt câu mới.","takeaway":""}""";
        return new(HttpStatusCode.OK)
        {
            Content = JsonContent.Create(new { candidates = new[] { new { content = new { parts = new[] { new { text } } } } } })
        };
    }
}
