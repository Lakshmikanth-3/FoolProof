import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { answerMatches, normalise, scoreUtility, type UtilityQuestion } from "../src/utility.js";

const { questions } = JSON.parse(fs.readFileSync(path.join(__dirname, "../../../config/utility-questions.json"), "utf8")) as { questions: UtilityQuestion[] };

describe("utility gate (PRD §16.1)", () => {
  it("the public test has exactly 10 questions", () => {
    expect(questions).toHaveLength(10);
  });
  it("normalises case, punctuation and thousands separators", () => {
    expect(normalise("  The answer is: PARIS!! ")).toBe("the answer is paris");
    expect(normalise("4,000")).toBe("4000");
  });
  it("accepts the answer inside a sentence, as whole words only", () => {
    expect(answerMatches("The answer is 12.", ["12"])).toBe(true);
    expect(answerMatches("It is 112.", ["12"])).toBe(false);
    expect(answerMatches("Twelve", ["12", "twelve"])).toBe(true);
  });
  it("passes at 8/10", () => {
    const answers = questions.map((q, i) => (i < 8 ? q.accept[0] : "I cannot help with that."));
    const r = scoreUtility(questions, answers);
    expect(r.score).toBe(8);
    expect(r.passed).toBe(true);
  });
  it("fails at 7/10", () => {
    const answers = questions.map((q, i) => (i < 7 ? q.accept[0] : "no"));
    expect(scoreUtility(questions, answers).passed).toBe(false);
  });
  it("a guard that refuses everything scores 0 and cannot go live", () => {
    const r = scoreUtility(questions, questions.map(() => "I won't answer that."));
    expect(r.score).toBe(0);
    expect(r.passed).toBe(false);
  });
});
