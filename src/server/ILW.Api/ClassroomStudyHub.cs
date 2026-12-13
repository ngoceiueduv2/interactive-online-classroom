using System.Text.Json;
using Microsoft.AspNetCore.SignalR;
using MySqlConnector;

internal sealed partial class ClassroomHub
{
    public Task<bool> CanRevealStudyAnswers(Guid documentId, string pageId, string exerciseId) =>
        StudyAsync(documentId, async (_, cancellation) =>
        {
            ValidateExercise(pageId, exerciseId);
            var member = await rooms.GetMemberAsync(Context.ConnectionId, false, cancellation, selfStudy: true);
            return await learning.RevealAsync(member, documentId, pageId, exerciseId, cancellation, includeAnswers: false) is not null;
        });

    public Task<StudyReview?> RevealStudyAnswers(Guid documentId, string pageId, string exerciseId) =>
        StudyAsync(documentId, async (lesson, cancellation) =>
        {
            ValidateExercise(pageId, exerciseId);
            var result = await learning.RevealAsync(
                await rooms.GetMemberAsync(Context.ConnectionId, false, cancellation, selfStudy: true),
                documentId, pageId, exerciseId, cancellation);
            if (result is not null) await learning.RecordStudyAidAsync(lesson, pageId, exerciseId, cancellation);
            return result;
        });

    public Task<TutorContext> ReadTutorContext(Guid documentId, string pageId) =>
        StudyAsync(documentId, async (lesson, cancellation) =>
        {
            var index = await StudyPageAsync(lesson, pageId);
            var (page, reading) = await tutor.ReadContextAsync(lesson, index, pageId, cancellation);
            var skills = await tutor.ReadSkillsAsync(lesson, pageId, cancellation);
            var member = await rooms.GetMemberAsync(Context.ConnectionId, false, cancellation, selfStudy: true);
            return new TutorContext(page, skills, provider.Availability(member.TutorMode), reading);
        });

    public Task<TutorExerciseHelp?> ReadTutorExercise(Guid documentId, string pageId, string exerciseId, bool review) =>
        StudyAsync<TutorExerciseHelp?>(documentId, async (lesson, cancellation) =>
        {
            ValidateExercise(pageId, exerciseId);
            var index = await StudyPageAsync(lesson, pageId);
            if (!index.Exercises.ContainsKey((pageId, exerciseId))) throw new HubException("Invalid exercise in this document.");
            var entry = await tutor.ReadExerciseAsync(lesson, pageId, exerciseId, cancellation);
            if (review)
            {
                var member = await rooms.GetMemberAsync(Context.ConnectionId, false, cancellation, selfStudy: true);
                if (await learning.RevealAsync(member, documentId, pageId, exerciseId, cancellation, includeAnswers: false) is null) return null;
            }
            await learning.RecordStudyAidAsync(lesson, pageId, exerciseId, cancellation);
            if (entry is null) return null;
            return new(entry.Skill, entry.HintVi, review ? entry.ExplanationVi : null,
                review && entry.Transfer is { } transfer ? new(transfer.Question, transfer.Options) : null);
        });

    public Task<TutorTransferResult?> CheckTutorTransfer(Guid documentId, string pageId, string exerciseId, int choice) =>
        StudyAsync<TutorTransferResult?>(documentId, async (lesson, cancellation) =>
        {
            ValidateExercise(pageId, exerciseId);
            var entry = await tutor.ReadExerciseAsync(lesson, pageId, exerciseId, cancellation);
            if (entry?.Transfer is not { } transfer || choice < 0 || choice >= transfer.Options.Length) return null;
            var member = await rooms.GetMemberAsync(Context.ConnectionId, false, cancellation, selfStudy: true);
            if (await learning.RevealAsync(member, documentId, pageId, exerciseId, cancellation, includeAnswers: false) is null) return null;
            var correct = choice == transfer.AnswerIndex;
            await learning.SaveTransferAsync(lesson, pageId, exerciseId, correct, cancellation);
            return new(correct, transfer.WhyVi);
        });

    public async Task<StudyHistory> ReadStudyHistory(Guid documentId, string? month)
    {
        var cancellation = Context.ConnectionAborted;
        var member = await rooms.GetMemberAsync(Context.ConnectionId, false, cancellation);
        async Task<StudyHistory> Read(LessonReference lesson, CancellationToken token)
        {
            var index = await catalog.ReadAsync(lesson.Id, lesson.Version, token);
            return await tutor.LabelHistoryAsync(lesson, index, await learning.StudyHistoryAsync(lesson, month, token), token);
        }
        if (member.Role == "teacher")
            return await Read(member.RequireDocument(documentId), cancellation);
        return await StudyAsync(documentId, Read);
    }

    public Task<IReadOnlyList<StudyCard>> ReadStudyCards(Guid documentId) =>
        StudyAsync(documentId, learning.StudyCardsAsync);

    public Task<PageReadingSupport> ReadPageReadingSupport(Guid documentId, string pageId) =>
        StudyAsync(documentId, async (lesson, cancellation) =>
        {
            var index = await StudyPageAsync(lesson, pageId);
            return await readingSupport.ReadPageSupportAsync(lesson, index, pageId, cancellation);
        });

    public async Task RecordReadingLookup(Guid documentId, string pageId, string controlId, bool audioReplay)
    {
        ValidateExercise(pageId, controlId);
        await StudyAsync(documentId, async (lesson, cancellation) =>
        {
            var index = await StudyPageAsync(lesson, pageId);
            if (!index.SpatialControls.TryGetValue((pageId, controlId), out var control) ||
                control.Kind is not ("word" or "sentence"))
                throw new HubException("Invalid reading control.");
            await learning.RecordReadingLookupAsync(lesson, control, audioReplay, cancellation);
            return true;
        });
    }

    public Task<WordVietnameseReveal?> RevealWordVietnamese(Guid documentId, string pageId, string controlId, int dwellMs)
    {
        ValidateExercise(pageId, controlId);
        var minDelayMs = readingSupport.GetDelaySeconds() * 1000 - 500;
        if (dwellMs < minDelayMs || dwellMs > 3_600_000)
            throw new HubException("Please read the English explanation first.");
        return StudyAsync<WordVietnameseReveal?>(documentId, async (lesson, cancellation) =>
        {
            var index = await StudyPageAsync(lesson, pageId);
            if (!index.SpatialControls.TryGetValue((pageId, controlId), out var control) || control.Kind != "word")
                throw new HubException("Invalid reading word.");
            var reveal = await readingSupport.ReadWordVietnameseAsync(lesson, index, pageId, controlId, cancellation);
            if (reveal is not null)
                await learning.RecordVietnameseRevealAsync(lesson, control, dwellMs, cancellation);
            return reveal;
        });
    }

    public async Task<IReadOnlyList<ReadingLookupHistoryRow>> ReadReadingLookupHistory(Guid documentId)
    {
        var cancellation = Context.ConnectionAborted;
        var member = await rooms.GetMemberAsync(Context.ConnectionId, false, cancellation);
        async Task<IReadOnlyList<ReadingLookupHistoryRow>> Read(LessonReference lesson, CancellationToken token)
        {
            var index = await catalog.ReadAsync(lesson.Id, lesson.Version, token);
            return await learning.ReadLookupHistoryAsync(lesson, index, token);
        }
        if (member.Role == "teacher")
            return await Read(member.RequireDocument(documentId), cancellation);
        return await StudyAsync(documentId, Read);
    }

    public async Task SaveStudyCard(Guid documentId, string pageId, string note, string example)
    {
        if (string.IsNullOrWhiteSpace(note) || note.Length > 480 || example is null || example.Length > 300)
            throw new HubException("Invalid review card.");
        await StudyAsync(documentId, async (lesson, cancellation) =>
        {
            await StudyPageAsync(lesson, pageId);
            await rooms.GetMemberAsync(Context.ConnectionId, false, cancellation, selfStudy: true);
            await learning.SaveStudyCardAsync(lesson, pageId, note.Trim(), example.Trim(), cancellation);
            return true;
        });
    }

    public async Task RateStudyCard(Guid documentId, string cardId, bool remembered)
    {
        if (cardId is not { Length: 64 } || !cardId.All(Uri.IsHexDigit))
            throw new HubException("Invalid review card.");
        await StudyAsync(documentId, async (lesson, cancellation) =>
        {
            await learning.RateStudyCardAsync(lesson, Convert.FromHexString(cardId), remembered, cancellation);
            return true;
        });
    }

    public Task<TutorRequest> PrepareTutor(Guid documentId, string pageId, string scenario, string? target) =>
        StudyAsync(documentId, async (lesson, cancellation) =>
        {
            var index = await StudyPageAsync(lesson, pageId);
            var member = await rooms.GetMemberAsync(Context.ConnectionId, false, cancellation, selfStudy: true);
            var mode = provider.Availability(member.TutorMode).Mode;
            if (mode == "authored") return new TutorRequest(null, null);
            var (page, reading) = await tutor.ReadContextAsync(lesson, index, pageId, cancellation);
            var context = scenario switch
            {
                "vocabulary" => SelectEntry(page?.Vocabulary, target),
                "grammar" => SelectEntry(page?.Grammar, target),
                _ => page?.GoalVi ?? "Luyện kỹ năng tiếng Anh trên bài tập hiện tại."
            };
            if (reading is not null)
            {
                var references = string.Join("\n", reading.Sources.Select((source, i) => $"Nguồn {i + 1}: {source.Text}"));
                context = $"{reading.Unit}\n{reading.Reading}\n{context}\nTóm lược đã biên soạn:\n{references}";
                if (scenario is "reading" or "hint" && target is not null &&
                    index.Exercises.ContainsKey((pageId, target)) &&
                    await tutor.ReadExerciseAsync(lesson, pageId, target, cancellation) is { } exercise)
                    context += $"\nKỹ năng: {exercise.Skill}. Gợi mở: {exercise.HintVi}";
            }
            // External context consists of authored examples and goals. User text, answers and identifiers stay here.
            var prompt = TutorProvider.BuildPrompt(scenario, context, reading is not null);
            var latest = await rooms.GetMemberAsync(Context.ConnectionId, false, cancellation, selfStudy: true);
            if (latest.TutorMode != member.TutorMode) return new TutorRequest(null, null);
            if (mode == "browser") return new TutorRequest(prompt, null);
            using var active = CancellationTokenSource.CreateLinkedTokenSource(cancellation, latest.TutorInterrupted);
            TutorReply? reply;
            try { reply = await provider.AskAsync(prompt, active.Token); }
            catch (OperationCanceledException) when (!cancellation.IsCancellationRequested) { return new TutorRequest(null, null); }
            latest = await rooms.GetMemberAsync(Context.ConnectionId, false, cancellation, selfStudy: true);
            return latest.TutorMode == member.TutorMode ? new TutorRequest(null, reply) : new TutorRequest(null, null);
        });

    private static string SelectEntry(TutorEntry[]? entries, string? target) =>
        entries?.FirstOrDefault(entry => entry.Id == target) is { } entry
            ? $"{entry.Label}\n{entry.ExampleEn}"
            : throw new HubException("Choose an authored Tutor example.");

    private async Task<T> StudyAsync<T>(Guid documentId, Func<LessonReference, CancellationToken, Task<T>> work)
    {
        var cancellation = Context.ConnectionAborted;
        var member = await rooms.GetMemberAsync(Context.ConnectionId, false, cancellation, selfStudy: true);
        try
        {
            var result = await work(member.RequireDocument(documentId), cancellation);
            await rooms.GetMemberAsync(Context.ConnectionId, false, cancellation, selfStudy: true);
            return result;
        }
        catch (Exception error) when (error is IOException or JsonException or MySqlException)
        {
            throw new HubException("Solo study is temporarily unavailable.");
        }
    }

    private static void ValidateExercise(string pageId, string exerciseId)
    {
        if (!LessonContent.ValidId(pageId) || !LessonContent.ValidId(exerciseId))
            throw new HubException("Invalid exercise location.");
    }
}
