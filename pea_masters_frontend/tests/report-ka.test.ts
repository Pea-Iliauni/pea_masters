import { expect, test } from "bun:test"
import { georgian } from "../src/lib/report-ka"

const t = georgian({ "Computer Science": "კომპიუტერული მეცნიერებები", "Arts and Sciences": "ხელოვნება და მეცნიერებები", "Article": "სტატია" })

test("words, names from the data, and numbers", () => {
  expect(t("Key figures")).toBe("ძირითადი მაჩვენებლები")
  expect(t("key FIGURES")).toBe("ძირითადი მაჩვენებლები")
  expect(t("Computer Science")).toBe("კომპიუტერული მეცნიერებები")
  expect(t("Computer Science (12)")).toBe("კომპიუტერული მეცნიერებები (12)")
  expect(t("2.1 Article")).toBe("2.1 სტატია")
  expect([t("12.5"), t("—"), t("")]).toEqual(["12.5", "—", ""])
  expect(t(" People ")).toBe(" თანამშრომლები ")
})

test("titles made from fields, without taking names apart", () => {
  expect(t("Median score by faculty")).toBe("ქულის მედიანა (ფაკულტეტი)")
  expect(t("Arts and Sciences")).toBe("ხელოვნება და მეცნიერებები")
  expect(t("Rock and Roll")).toBe("Rock and Roll")
  expect(t("Someone's own words")).toBe("Someone's own words")
  expect(t("log(1 + Citations)")).toBe("log(1 + ციტირებები)")
})

test("the server's sentences, with what's in them", () => {
  const sentences = [
    "The groups do not clearly differ (p = 0.237; Welch's t-test, chosen because the values look normal in every group). Effect size: small.",
    "A very strong positive relationship (Spearman ρ = 0.93, p < 0.001): unlikely to be chance. A relationship isn't a cause.",
    "The two look linked (p = 0.010). Strength: medium.",
    "No clear change (p = 0.085): differences like these could be chance. Paired t-test, chosen because the changes look normal. Effect size: small.",
    "The values rose by 10.5 on average (p < 0.001): unlikely to be chance. Wilcoxon signed-rank test, chosen because the changes don't look normal. Effect size: large.",
    "No clear change (p = 0.062): differences like these could be chance. Wilcoxon signed-rank test, chosen because the changes don't look normal. With fewer than 6 people whose value changed, this test can't rule out chance.",
    "6 of 6 pairs are related more than chance explains. The strongest: Score (approved entries) and Entries sent (ρ = 0.93). A relationship isn't a cause.",
    "Together they explain 57% of the differences in Score (approved entries) (p = 0.003). Clearly related, with the others held the same: Entries sent. This isn't proof of a cause.",
    "The first two patterns show 90% of the differences between people: pattern 1 is mostly Entries sent, Score (approved entries); pattern 2 is mostly Entries sent, Score (approved entries) (the other way).",
    "There's some grouping (silhouette 0.50; 1 is perfect). Shown as 2 groups, the number that separates them best.",
    "Faculty shows no clear difference (p = 0.153). Academic position matters (p = 0.013). There's no clear sign that one depends on the other (p = 0.357).",
    "34 people. 2 left out because a value is missing.",
    "Department: compared with Computer Science. Academic position: compared with Article.",
    "Only 3 values: treat these figures with care.",
    "34 people for 8 estimates is few (10 for each is a good rule): treat the result with care.",
  ]
  for (const sentence of sentences) {
    const ka = t(sentence)
    expect(ka).not.toBe(sentence)
    // Only symbols and statistics' own names stay in Latin letters
    expect(ka.replace(/Web of Science|ANOVA|PCA|Excel|\bp\b|\bt\b|\bU\b|\bd\b/g, "")).not.toMatch(/[A-Za-z]{2,}/)
  }
})
