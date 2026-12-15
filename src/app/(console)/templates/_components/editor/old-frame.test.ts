import assert from 'node:assert/strict';
import { test } from 'node:test';
import { inOldFrame } from './old-frame';

const FRAME = '<table class="email-bg" width="100%"><tr><td><p>{{.Body}}</p><a href="https://yildizskylab.com/kvkk-metni.pdf">KVKK</a></td></tr></table>';

test('a body in the frame without its mark is in the old frame', () => {
  assert.equal(inOldFrame(FRAME, true), true);
});

test("a body in today's frame, marked on its root, is not", () => {
  assert.equal(inOldFrame(FRAME.replace('<table class="email-bg"', '<table data-skynotify-frame="2" class="email-bg"'), true), false);
});

test('a body written without the frame says nothing', () => {
  assert.equal(inOldFrame('<!DOCTYPE html><html><body><p>Etkinlik iptal edildi.</p></body></html>', true), false);
  assert.equal(inOldFrame('<p>KVKK: https://yildizskylab.com/kvkk-metni.pdf</p>', true), false);
  assert.equal(inOldFrame('', true), false);
  assert.equal(inOldFrame(null, true), false);
});

test('until the frame marks its links (ticket 20), nothing is said: publishing again would change nothing', () => {
  assert.equal(inOldFrame(FRAME), false);
});
