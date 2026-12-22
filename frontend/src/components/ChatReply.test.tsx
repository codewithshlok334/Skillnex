import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { ChatReply, parseChatReply, safeChatHref } from './ChatReply';

describe('safe reply links', () => {
  it.each(['javascript:alert(1)', 'JaVaScRiPt:alert(1)', 'data:text/html,<script>', '//evil.example', '/\\evil.example', 'https://user:secret@example.com', '/api/logout', '/app/../api/logout', '/app/%2e%2e/api/logout', 'https://example.com\nanything', 'file:///secret'])('does not create a link for %s', value => {
    expect(safeChatHref(value)).toBeNull();
  });
  it('allows ordinary web links and links inside the workspace', () => {
    expect(safeChatHref('https://example.com/docs?a=1&b=2#part')).toBe('https://example.com/docs?a=1&b=2#part');
    expect(safeChatHref('http://example.com')).toBe('http://example.com/');
    expect(safeChatHref('/app/algotheatre?algorithm=tree-inorder')).toBe('/app/algotheatre?algorithm=tree-inorder');
    expect(safeChatHref('/app')).toBe('/app');
  });
  it('renders escaped content and prevents unsafe model-provided HTML or URLs', () => {
    const html = renderToStaticMarkup(<ChatReply content={'<img src=x onerror="alert(1)">\n\n[x](javascript:bad) [route](/app/codelab) [docs](https://example.com)'} />);
    expect(html).toContain('&lt;img');
    expect(html).not.toContain('<img');
    expect(html).not.toContain('href="javascript:');
    expect(html).toContain('href="/app/codelab"');
    expect(html).toContain('rel="noopener noreferrer"');
  });
});

describe('code blocks', () => {
  it('preserves all code whitespace for display and copy, without interpreting code as Markdown', () => {
    const code = '  const html = "<script>";\n\t// **not bold**\n\n';
    const blocks = parseChatReply('Before\n\n```cpp\n' + code + '```\nAfter');
    expect(blocks).toEqual([{kind:'paragraph',text:'Before'},{kind:'code',language:'cpp',code},{kind:'paragraph',text:'After'}]);
    const html = renderToStaticMarkup(<ChatReply content={'```cpp\n' + code + '```'} />);
    expect(html).toContain('Copy code');
    expect(html).toContain('&lt;script&gt;');
    expect(html).not.toContain('<strong>');
  });
  it('keeps incomplete code and multiple fenced blocks separate', () => {
    expect(parseChatReply('```java\nint n = 2;\n```\n\n~~~python\nprint(2)')).toEqual([
      {kind:'code',language:'java',code:'int n = 2;\n'},
      {kind:'code',language:'python',code:'print(2)'},
    ]);
    expect(parseChatReply('```\nx\n')).toEqual([{kind:'code',language:'Code',code:'x\n'}]);
  });
  it('requires a matching fence and bounds displayed language labels', () => {
    expect(parseChatReply('````js\n```\nconst x = 1;\n````')).toEqual([{kind:'code',language:'js',code:'```\nconst x = 1;\n'}]);
    expect(parseChatReply('```<img src=x>\nx\n```')[0]).toMatchObject({kind:'code',language:'Code'});
  });
});

describe('structured answers', () => {
  it('renders separate paragraphs, semantic lists, headings, emphasis and quotes', () => {
    const html = renderToStaticMarkup(<ChatReply content={'## Steps\n\nFirst **point** with `code`.\nSecond line.\n\n3. Compare\n4. Choose\n\n- Test\n- Review\n\n> Small example\n> Same quote'} />);
    expect(html).toContain('<h4');
    expect(html).toContain('<ol start="3">');
    expect(html).toContain('<ul>');
    expect(html).toContain('<strong>point</strong>');
    expect(html).toContain('<blockquote>Small example\nSame quote</blockquote>');
  });
  it('parses aligned tables without splitting inline code or escaped pipe cells', () => {
    expect(parseChatReply('| Approach | Cost |\n| :--- | ---: |\n| `a | b` | O(n) |\n| x\\|y | 2 |')).toEqual([
      {kind:'table',headers:['Approach','Cost'],align:['left','right'],rows:[['`a | b`','O(n)'],['x|y','2']]},
    ]);
    const html = renderToStaticMarkup(<ChatReply content={'Name | Value\n--- | ---\nA | **2**'} />);
    expect(html).toContain('aria-label="Answer table"');
    expect(html).toContain('<th scope="col"');
    expect(html).toContain('<strong>2</strong>');
  });
  it('does not discard a malformed table row or treat ordinary dashes as table syntax', () => {
    const blocks = parseChatReply('A | B\n--- | ---\nx | y | z\n\nNo table\n---');
    expect(blocks[1]).toEqual({kind:'paragraph',text:'x | y | z'});
    expect(blocks[2]).toEqual({kind:'paragraph',text:'No table\n---'});
  });
});
