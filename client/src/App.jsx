import { useCallback, useEffect, useRef, useState } from 'react';
import Controls from './Controls.jsx';
import Critique from './Critique.jsx';
import Screenshot from './Screenshot.jsx';
import { getStatus, prepareImage, requestRoast } from './lib.js';
import { SAMPLE_IMAGE, sampleCritique } from './sample.js';

export default function App() {
  const [status, setStatus] = useState(null); // null while checking
  const live = status && status.live;
  const [doneness, setDoneness] = useState('medium');
  const [shot, setShot] = useState(null); // { blob, url }, or null for the sample
  const [critique, setCritique] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState(0);
  const [dragging, setDragging] = useState(false);
  const request = useRef(null);

  useEffect(() => {
    getStatus().then(setStatus);
  }, []);

  // Release the previous preview when it is replaced.
  useEffect(() => () => shot && URL.revokeObjectURL(shot.url), [shot]);

  const reset = useCallback(() => {
    request.current?.abort();
    request.current = null;
    setLoading(false);
    setCritique(null);
    setError('');
    setSelected(0);
  }, []);

  const chooseFile = useCallback(
    async (file) => {
      if (!file) return;
      if (!live) {
        setError('This copy of the site has no API key, so it only shows the sample.');
        return;
      }
      reset();
      try {
        const blob = await prepareImage(file);
        setShot({ blob, url: URL.createObjectURL(blob) });
      } catch (err) {
        setError(err.message);
      }
    },
    [live, reset],
  );

  useEffect(() => {
    const onPaste = (event) => {
      const file = [...(event.clipboardData?.files ?? [])].find((f) => f.type.startsWith('image/'));
      if (file) chooseFile(file);
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [chooseFile]);

  async function roast() {
    reset();
    const controller = new AbortController();
    request.current = controller;
    setLoading(true);
    try {
      const result = await requestRoast(shot.blob, doneness, controller.signal);
      if (request.current === controller) setCritique(result);
    } catch (err) {
      if (request.current === controller) setError(err.message);
    } finally {
      if (request.current === controller) setLoading(false);
    }
  }

  function showSample() {
    reset();
    setShot(null);
  }

  const shown = shot ? critique : sampleCritique(doneness);

  return (
    <div
      className={dragging ? 'page is-dragging' : 'page'}
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setDragging(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        chooseFile(e.dataTransfer.files[0]);
      }}
    >
      <div className="awning" aria-hidden="true" />
      <main>
        <header className="intro">
          <div>
            <h1>UI Roast</h1>
            <p>
              Bring in a screenshot of your website. You’ll get jokes at its expense, pinned to the
              problems, and a real fix for each one.
            </p>
          </div>
          <Controls
            live={live}
            reviewer={status?.reviewer}
            doneness={doneness}
            onDoneness={setDoneness}
            hasShot={Boolean(shot)}
            hasCritique={Boolean(critique)}
            loading={loading}
            onFile={chooseFile}
            onRoast={roast}
            onCancel={reset}
            onSample={showSample}
          />
        </header>

        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}

        <div className="counter">
          <Screenshot
            src={shot ? shot.url : SAMPLE_IMAGE}
            alt={shot ? 'Your screenshot' : 'Sample website for an invented shop called Kayak Barn'}
            issues={shown?.issues ?? []}
            selected={selected}
            onSelect={setSelected}
            loading={loading}
          />
          <section className="ticket" aria-label="Critique" aria-busy={loading}>
            {shown ? (
              <Critique critique={shown} isSample={!shot} selected={selected} onSelect={setSelected} />
            ) : (
              <div className="waiting" role="status">
                <h2>{loading ? 'Reading your design' : 'Ready when you are'}</h2>
                <p>
                  {loading
                    ? status?.reviewer === 'OpenRouter'
                      ? 'Free models can be slow. This can take up to three minutes.'
                      : 'This can take up to a minute.'
                    : 'Pick how harsh it should be, then select “Roast this screenshot”.'}
                </p>
              </div>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}
