import { useEffect, useState } from 'react';
import { SEVERITY, toMarkdown } from './lib.js';

function CopyButton({ text, children }) {
  const [label, setLabel] = useState(null);
  useEffect(() => {
    if (!label) return;
    const timer = setTimeout(() => setLabel(null), 2000);
    return () => clearTimeout(timer);
  }, [label]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setLabel('Copied');
    } catch {
      setLabel('Copying was blocked');
    }
  }
  return (
    <button type="button" className="link" onClick={copy}>
      <span aria-live="polite">{label ?? children}</span>
    </button>
  );
}

export default function Critique({ critique, isSample, selected, onSelect }) {
  const { score, verdict, strength, issues } = critique;
  return (
    <>
      <div className="verdict">
        <h2>{verdict}</h2>
        <p>
          <strong>{score} out of 100</strong>
          {isSample && ' for our sample site, Kayak Barn'}
        </p>
        <p>
          <strong>Worth keeping:</strong> {strength}
        </p>
      </div>

      <ol className="issues">
        {issues.map((issue, i) => {
          const open = i === selected;
          return (
            <li key={i} id={`issue-${i}`} className={open ? 'issue is-open' : 'issue'}>
              <h3>
                <button
                  type="button"
                  aria-expanded={open}
                  aria-controls={`fix-${i}`}
                  onClick={() => onSelect(open ? -1 : i)}
                >
                  <span className={`tag tag-${issue.severity}`}>{i + 1}</span>
                  <span className="issue-title">{issue.title}</span>
                  <span className="severity">{SEVERITY[issue.severity]}</span>
                </button>
              </h3>
              <div className="fix" id={`fix-${i}`} hidden={!open}>
                <p className="joke">{issue.roast}</p>
                <p>{issue.why}</p>
                <p>
                  <strong>Fix:</strong> {issue.fix}
                </p>
                {issue.css && (
                  <div className="css">
                    <pre tabIndex={0} aria-label="CSS for this fix">
                      <code>{issue.css}</code>
                    </pre>
                    <CopyButton text={issue.css}>Copy CSS</CopyButton>
                  </div>
                )}
              </div>
            </li>
          );
        })}
      </ol>
      <CopyButton text={toMarkdown(critique)}>Copy everything as Markdown</CopyButton>
    </>
  );
}
