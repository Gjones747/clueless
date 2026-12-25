// Same shapes as app/src/api/types.ts.
export type Clue = { category: string; categoryComment: string; value: number | null; text: string; round: 'jeopardy' | 'double' | 'final' | string; isDailyDouble: boolean; airDate: string };
export type ClueCard = {
  clue: Clue;
  answer: { correctResponse: string; alternates: string[] };
  wiki: { title: string; url: string; summary: string } | null;
};
