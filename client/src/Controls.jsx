import { useRef } from 'react';

const LEVELS = [
  { id: 'rare', name: 'Rare', hint: 'gentle' },
  { id: 'medium', name: 'Medium', hint: 'honest' },
  { id: 'well-done', name: 'Well done', hint: 'no mercy' },
];

export default function Controls(props) {
  const { live, reviewer, doneness, onDoneness, hasShot, hasCritique, loading } = props;
  const input = useRef(null);
  const choose = () => input.current.click();

  return (
    <div className="controls">
      <fieldset className="doneness" disabled={loading}>
        <legend>How do you want it?</legend>
        <div className="cuts">
          {LEVELS.map(({ id, name, hint }) => (
            <label key={id} className={`cut cut-${id}`}>
              <input
                type="radio"
                name="doneness"
                value={id}
                checked={doneness === id}
                onChange={() => onDoneness(id)}
              />
              <span className="cut-name">{name}</span>
              <span className="cut-hint">{hint}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <input
        ref={input}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        hidden
        onChange={(e) => {
          props.onFile(e.target.files[0]);
          e.target.value = ''; // lets the same file be chosen twice
        }}
      />

      <div className="actions">
        {loading ? (
          <button type="button" className="button" onClick={props.onCancel}>
            Cancel
          </button>
        ) : hasShot ? (
          <>
            <button type="button" className="button" onClick={props.onRoast}>
              {hasCritique ? 'Roast it again' : 'Roast this screenshot'}
            </button>
            <button type="button" className="link" onClick={choose}>
              Choose another
            </button>
            <button type="button" className="link" onClick={props.onSample}>
              Back to the sample
            </button>
          </>
        ) : (
          <button type="button" className="button" onClick={choose} disabled={!live}>
            Choose a screenshot
          </button>
        )}
      </div>

      <p className="note">
        {live === false
          ? 'You’re viewing the sample. Uploads need a server with an API key.'
          : 'You can also drop or paste one. '}
        {live && reviewer === 'OpenRouter' &&
          'It’s sent to free AI models through OpenRouter, which may keep it, so don’t upload anything private.'}
        {live && reviewer === 'Gemini' &&
          'It’s sent to Google Gemini, which may keep it on the free plan, so don’t upload anything private.'}
        {live && reviewer === 'Claude' && 'It’s sent to Claude for the critique and this app doesn’t save it.'}
      </p>
    </div>
  );
}
