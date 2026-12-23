import type { KeyIdeasDto, SynthesisDto, SynthesisResponse } from '@trace/shared';
import type { UseQueryResult } from '@tanstack/react-query';
import { isSynthesisRunning, useRequestSynthesis } from '../../api/synthesis';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { IconButton } from '../../components/IconButton';
import { IconRetry, IconSparkle } from '../../components/icons';
import { Mark } from '../../components/Mark';
import { MonoLabel } from '../../components/MonoLabel';
import { Spinner } from '../../components/Spinner';
import { formatDayMonth, pad2, plural, splitMarked } from '../../lib/format';
import styles from './SynthesisTab.module.css';

type Props = { bookId: number; query: UseQueryResult<SynthesisResponse> };

/**
 * Onglet Synthèse (6a) : la synthèse du livre lui-même (rédigée par l'IA à partir
 * de recherches web, si le livre a un ISBN), puis les points clés des notes du lecteur.
 */
export function SynthesisTab({ bookId, query }: Props) {
  if (query.isPending) {
    return (
      <div className={styles.loading}>
        <Spinner size={24} label="Chargement de la synthèse" />
      </div>
    );
  }
  if (query.isError) return <p className={styles.error}>{query.error.message}</p>;

  const { hasIsbn, synthesis, keyIdeas, updating } = query.data;
  return (
    <>
      <BookSynthesis bookId={bookId} hasIsbn={hasIsbn} synthesis={synthesis} />
      <KeyIdeas keyIdeas={keyIdeas} updating={updating} />
    </>
  );
}

function BookSynthesis({
  bookId,
  hasIsbn,
  synthesis,
}: {
  bookId: number;
  hasIsbn: boolean;
  synthesis: SynthesisDto | null;
}) {
  const request = useRequestSynthesis(bookId);
  const running = isSynthesisRunning(synthesis);

  if (!hasIsbn) {
    return (
      <Card className={styles.notice}>
        <p className={styles.noticeTitle}>Pas de synthèse du livre</p>
        <p className={styles.muted}>
          Elle n’est rédigée que pour un livre identifié par son ISBN. Ajoute-le avec « Modifier le livre », dans le menu
          en haut à droite.
        </p>
      </Card>
    );
  }

  const error = request.isError ? <p className={styles.error}>{request.error.message}</p> : null;

  if (!synthesis) {
    return (
      <Card className={styles.notice}>
        <p className={styles.noticeTitle}>Synthèse du livre</p>
        <p className={styles.muted}>L’IA cherche le livre sur le web et en rédige une synthèse.</p>
        <Button size="md" icon={<IconSparkle />} loading={request.isPending} onClick={() => request.mutate()}>
          Générer la synthèse
        </Button>
        {error}
      </Card>
    );
  }

  const content = synthesis.content;
  return (
    <section className={styles.book}>
      <div className={styles.banner}>
        <MonoLabel tone="ai" className={styles.bannerLabel}>
          <IconSparkle size={18} />
          Rédigé par l’IA · d’après le web
        </MonoLabel>
        <IconButton
          label="Régénérer la synthèse"
          className={styles.regenerate}
          disabled={running || request.isPending}
          onClick={() => request.mutate()}
        >
          <IconRetry size={20} />
        </IconButton>
      </div>
      {error}

      {running && (
        <p className={styles.running} role="status">
          <span className={styles.runningDot} />
          L’IA cherche le livre et rédige sa synthèse…
        </p>
      )}

      {!running && synthesis.status === 'error' && (
        <div className={styles.failure} role="alert">
          <p>{synthesis.error ?? 'La génération a échoué.'}</p>
          <Button variant="outline" size="md" icon={<IconRetry />} onClick={() => request.mutate()}>
            Réessayer
          </Button>
        </div>
      )}

      {!running && synthesis.status === 'insufficient' && (
        <Card className={styles.notice}>
          <p className={styles.noticeTitle}>Pas assez d’informations fiables</p>
          <p className={styles.muted}>
            {synthesis.reason ?? 'L’IA n’a pas trouvé de quoi rédiger une synthèse fiable de ce livre.'}
          </p>
        </Card>
      )}

      {content ? (
        <article className={styles.content}>
          <p className={styles.summary}>
            {splitMarked(content.summary).map((part, index) =>
              part.marked ? <Mark key={index}>{part.text}</Mark> : <span key={index}>{part.text}</span>,
            )}
          </p>

          {content.context && (
            <section>
              <MonoLabel className={styles.sectionLabel}>Contexte</MonoLabel>
              <p className={styles.context}>{content.context}</p>
            </section>
          )}

          {content.themes.length > 0 && (
            <section>
              <MonoLabel className={styles.sectionLabel}>Les grands points du livre</MonoLabel>
              <ol className={styles.themes}>
                {content.themes.map((theme, index) => (
                  <li key={index} className={styles.theme}>
                    <span className={styles.themeNumber}>{pad2(index + 1)}</span>
                    <div>
                      <h3 className={styles.themeTitle}>{theme.title}</h3>
                      <p className={styles.themeText}>{theme.text}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </section>
          )}

          {content.sources.length > 0 && (
            <footer className={styles.sources}>
              <MonoLabel>Sources consultées</MonoLabel>
              <ul className={styles.sourceList}>
                {content.sources.map((source) => (
                  <li key={source.uri}>
                    <a href={source.uri} target="_blank" rel="noreferrer noopener" className={styles.source}>
                      {source.title}
                    </a>
                  </li>
                ))}
              </ul>
            </footer>
          )}
        </article>
      ) : (
        running && (
          <div className={styles.skeletons} aria-hidden="true">
            <div className={`${styles.skeleton} ${styles.skeletonSummary}`} />
            <div className={`${styles.skeleton} ${styles.skeletonTheme}`} />
            <div className={`${styles.skeleton} ${styles.skeletonTheme}`} />
          </div>
        )
      )}
    </section>
  );
}

function KeyIdeas({ keyIdeas, updating }: { keyIdeas: KeyIdeasDto | null; updating: boolean }) {
  return (
    <section className={styles.mine}>
      <h2 className={styles.mineTitle}>Mes points clés</h2>
      {keyIdeas ? (
        <>
          <MonoLabel className={styles.sectionLabel}>
            D’après {plural(keyIdeas.notesCount, 'note')} · mis à jour le {formatDayMonth(keyIdeas.generatedAt)}
          </MonoLabel>
          <ol className={styles.ideas}>
            {keyIdeas.ideas.map((idea, index) => (
              <li key={index} className={styles.idea}>
                <span className={styles.ideaNumber}>{pad2(index + 1)}</span>
                <span>{idea}</span>
              </li>
            ))}
          </ol>
        </>
      ) : (
        <p className={styles.muted}>
          {updating
            ? 'Tes points clés sont en cours de rédaction…'
            : 'Les points clés de tes notes apparaîtront après ta première session.'}
        </p>
      )}
    </section>
  );
}
