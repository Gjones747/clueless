import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { grade } from './grade.ts';

const cases = JSON.parse(readFileSync(new URL('../../testdata/grader-cases.json', import.meta.url), 'utf8'));
for (const c of cases) test(c.note, () => assert.equal(grade(c.typed, c.correct, c.alternates), c.expected));
