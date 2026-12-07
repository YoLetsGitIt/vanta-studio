'use client';

// Shows booking photos in a modal over the panel, one at a time, instead of a new tab.
// Arrow keys or the Previous/Next buttons step through when there are several.
import { useEffect, useState } from 'react';
import Dialog from '@/components/ui/Dialog';
import Button from '@/components/ui/Button';
import styles from './PhotoViewerModal.module.css';

export default function PhotoViewerModal({ title = 'Photo', photos, index: start = 0, onClose }) {
  const [index, setIndex] = useState(start);
  const count = photos.length;
  const photo = photos[Math.min(index, count - 1)];
  const step = by => setIndex(i => (i + by + count) % count);

  useEffect(() => {
    if (count < 2) return undefined;
    const onKey = event => {
      if (event.key === 'ArrowLeft') { event.preventDefault(); step(-1); }
      if (event.key === 'ArrowRight') { event.preventDefault(); step(1); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [count]);

  if (!photo) return null;
  return (
    <Dialog
      title={title}
      description={count > 1 ? `${index + 1} of ${count}` : undefined}
      onClose={onClose}
      maxWidth={880}
      className={styles.dialog}
      footer={(
        <div className={styles.footer}>
          {count > 1 && (
            <div className={styles.steps}>
              <Button variant="secondary" onClick={() => step(-1)} aria-label="Previous photo">‹ Previous</Button>
              <Button variant="secondary" onClick={() => step(1)} aria-label="Next photo">Next ›</Button>
            </div>
          )}
          <Button variant="primary" onClick={onClose}>Close</Button>
        </div>
      )}
    >
      <div className={styles.frame}>
        <img key={photo.url} src={photo.url} alt={count > 1 ? `${title} ${index + 1} of ${count}` : title} className={styles.image} />
      </div>
    </Dialog>
  );
}
