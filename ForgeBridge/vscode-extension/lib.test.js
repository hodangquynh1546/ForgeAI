const test = require('node:test');
const assert = require('node:assert');
const { slug, branchName, keysIn, specMarkdown, taskBrief, aiPrompt, shellQuote, submitComment } = require('./lib');
test('slug strips accents', () => assert.equal(slug('Đăng nhập hệ thống!'), 'dang-nhap-he-thong'));
test('branch name', () => assert.equal(branchName({ key: 'SHOP-12', title: 'Đăng nhập', type: 'USER_STORY' }), 'feature/SHOP-12-dang-nhap'));
test('bug branch', () => assert.equal(branchName({ key: 'SHOP-3', title: 'Lỗi', type: 'BUG' }), 'fix/SHOP-3-loi'));
test('keysIn', () => assert.deepEqual(keysIn('feature/SHOP-12-x, fixes ABC-7 and shop-1'), ['SHOP-12', 'ABC-7']));
test('spec markdown mentions flow', () => assert.match(specMarkdown({ key: 'A-1', title: 't', status: 'TO_DO', priority: 'LOW', project: 'p', spec: { name: 'n', main_flow: [{ step: 1, actor: 'K', action: 'x', expected_result: 'ok' }] } }), /1\. K: x → ok/));
test('brief includes spec, design and rules', () => {
  const b = taskBrief({ key: 'A-1', title: 'Đăng nhập', status: 'TO_DO', priority: 'HIGH', project: 'p' },
    [{ title: 'ERD', scope: 'project', content: 'x'.repeat(50) }, { title: 'Rỗng', content: '' }], 'feature/A-1-dang-nhap', 20);
  assert.match(b, /# A-1: Đăng nhập/);
  assert.match(b, /### ERD \(toàn dự án\)\n\nx{20}\n\n_\(đã cắt bớt\)_/);
  assert.doesNotMatch(b, /Rỗng/);
  assert.match(b, /branch `feature\/A-1-dang-nhap`/);
});
test('prompt points at brief', () => assert.match(aiPrompt({ key: 'A-1', title: 't' }, '.forge/tasks/A-1.md'), /A-1.*\.forge\/tasks\/A-1\.md/));
test('shell quote escapes single quotes', () => assert.equal(shellQuote("it's"), `'it'\\''s'`));
test('submit comment lists commits', () => {
  const c = submitComment('feature/A-1', ['abc A-1: x', 'def A-1: y']);
  assert.match(c, /2 commit/);
  assert.match(c, /- abc A-1: x\n- def A-1: y/);
});
