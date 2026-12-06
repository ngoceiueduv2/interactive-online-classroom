import reviewRaw from "../../../pedagogy-packs/unit-1A.v2.review.json" with { type: "json" };
import styles from "./ReviewerScorecardView.module.css";

interface ReviewReport {
  lessonId: string;
  unitCode: string;
  audienceProfileBand: string;
  unitSha256: string;
  spatialSha256: string;
  revisionRound: number;
  deterministicGatePassed: boolean;
  trojanHoneypot: {
    injectedFaultType: string;
    detectedByPersona: string;
    caught: boolean;
  };
  personaReviews: {
    persona: string;
    skillName: string;
    cleanRoomContextVerified: boolean;
    verdict: string;
    ablationTraces?: {
      itemId: string;
      s1PassageHiddenConfidence: number;
      s2PassageAndHint1Confidence: number;
      s3FullHintConfidence: number;
      spoilerDetected: boolean;
      learnerNoteVi: string;
    }[];
    findings: {
      itemId: string;
      criterion: string;
      barsScore: number;
      evidenceVi: string;
    }[];
  }[];
  packQualityScore: number;
  verdict: string;
}

const REPORT = reviewRaw as unknown as ReviewReport;

const BOOK_BANDS = [
  {
    band: "YL_STARTERS_6_8",
    books: "Cambridge Pre-A1 Starters",
    tier: "T0_SENSORY_CONCRETE (0 thuật ngữ)",
    maxWords: "16 chữ",
    ai: "OFF_STRICT (0% AI)",
  },
  {
    band: "YL_MOVERS_8_10",
    books: "Cambridge A1 Movers",
    tier: "T1_FUNCTIONAL_LABELS",
    maxWords: "22 chữ",
    ai: "OFF_STRICT (0% AI)",
  },
  {
    band: "YL_FLYERS_9_12",
    books: "Cambridge A2 Flyers",
    tier: "T2_BASIC_POS_TENSE",
    maxWords: "30 chữ",
    ai: "OFF_STRICT (Viết → GV)",
  },
  {
    band: "TEEN_KET_RE1",
    books: "Cambridge KET · Reading Explorer 1",
    tier: "T3_CLAUSE_COLLOCATION",
    maxWords: "45 chữ",
    ai: "ADULT_CONFIG_GUARDED",
  },
  {
    band: "TEEN_PET_RE2",
    books: "Cambridge PET · Reading Explorer 2",
    tier: "T4_DISCOURSE_COHESION",
    maxWords: "52 chữ",
    ai: "ADULT_CONFIG_GUARDED",
  },
  {
    band: "ACADEMIC_RE3_4",
    books: "Reading Explorer 3 & 4",
    tier: "T5_RHETORICAL_EPISTEMIC",
    maxWords: "60 chữ",
    ai: "ADULT_CONFIG_GUARDED",
  },
];

export function ReviewerScorecardView() {
  return (
    <section className={styles.panelWrap} data-testid="reviewer-scorecard-view">
      <div className={styles.summaryBanner}>
        <div>
          <h2 className={styles.summaryHeadline}>
            🛡️ Biên bản Hội đồng 4 Reviewer AI Độc lập (Clean-Room Skills ·{" "}
            {REPORT.lessonId} Unit {REPORT.unitCode})
          </h2>
          <p className={styles.summarySub}>
            Khóa mật mã SHA-256: <code>{REPORT.unitSha256.slice(0, 16)}…</code>{" "}
            · Vòng hiệu chỉnh: <strong>Round {REPORT.revisionRound}</strong> ·
            Bẫy Trojan Honeypot:{" "}
            <strong>
              {REPORT.trojanHoneypot.caught ? "✅ ĐÃ BẮT SỐNG 100%" : "❌ LỌT"}
            </strong>{" "}
            ({REPORT.trojanHoneypot.detectedByPersona})
          </p>
        </div>
        <span className={styles.scorePill} data-testid="reviewer-verdict-pill">
          {REPORT.verdict} · Q = {(REPORT.packQualityScore * 100).toFixed(1)}%
        </span>
      </div>

      <div className={styles.gridTwo}>
        {REPORT.personaReviews.map((pr) => (
          <article
            key={pr.persona}
            className={styles.card}
            data-testid={`persona-card-${pr.persona}`}
          >
            <h3 className={styles.cardTitle}>{pr.persona}</h3>
            <div className={styles.metaBadgeRow}>
              <span className={styles.tag}>Skill: {pr.skillName}</span>
              <span className={`${styles.tag} ${styles.tagPass}`}>
                Clean-Room: {pr.verdict}
              </span>
            </div>
            <ul className={styles.findingList}>
              {pr.findings.map((f, idx) => (
                <li key={idx}>
                  <strong>
                    [{f.criterion} = {f.barsScore}/2 · {f.itemId}]
                  </strong>{" "}
                  {f.evidenceVi}
                </li>
              ))}
              {pr.ablationTraces?.slice(0, 2).map((tr) => (
                <li key={`tr-${tr.itemId}`}>
                  <strong>
                    [Ablation S1→S2→S3 · {tr.itemId}]:{" "}
                    {Math.round(tr.s1PassageHiddenConfidence * 100)}% →{" "}
                    {Math.round(tr.s2PassageAndHint1Confidence * 100)}% →{" "}
                    {Math.round(tr.s3FullHintConfidence * 100)}%
                  </strong>{" "}
                  — {tr.learnerNoteVi}
                </li>
              ))}
            </ul>
          </article>
        ))}
      </div>

      <article className={styles.card}>
        <h3 className={styles.cardTitle}>
          📚 Khung Tham số Tổng quát 9 Đầu sách (6 AudienceProfileBands × 12
          Task Archetypes)
        </h3>
        <div className={styles.tableWrap}>
          <table className={styles.matrixTable}>
            <thead>
              <tr>
                <th>AudienceProfileBand</th>
                <th>Đầu sách áp dụng (9 quyển)</th>
                <th>Trần thuật ngữ (P10 Gate)</th>
                <th>Độ dài gợi ý tối đa</th>
                <th>Chính sách AI Runtime</th>
              </tr>
            </thead>
            <tbody>
              {BOOK_BANDS.map((row) => (
                <tr key={row.band}>
                  <td>
                    <code>{row.band}</code>
                  </td>
                  <td>{row.books}</td>
                  <td>{row.tier}</td>
                  <td>{row.maxWords}</td>
                  <td>
                    <span className={`${styles.tag} ${styles.tagTrojan}`}>
                      {row.ai}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </article>
    </section>
  );
}
