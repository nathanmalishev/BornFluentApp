import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { languagePath } from '../lib/languages';
import { Link, useSearchParams } from 'react-router-dom';
import { AppShell } from '../components/AppShell';
import { Icon } from '../components/Icon';
import { tagChipClass } from '../components/vocab/TagChip';
import { useApp, type Tag } from '../lib/store';

const LENGTH_ERROR = 'Enter a tag name between 1 and 40 characters.';
const DUPLICATE_ERROR = 'You already have a tag with that name.';

function parseEditId(raw: string | null): number | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const parsed = Number(trimmed);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

function wordCountLabel(count: number): string {
  if (count === 0) return 'No words';
  if (count === 1) return '1 word';
  return `${count} words`;
}

function dueCountLabel(count: number): string {
  if (count === 0) return 'Nothing due';
  if (count === 1) return '1 due';
  return `${count} due`;
}

export function TagsPage() {
  const {
    tags,
    wordProgress,
    createTagStrict,
    updateTag,
    deleteTag,
    dueTagCounts,
    pushFlash,
    refreshFromServer,
    language,
  } = useApp();
  const [searchParams, setSearchParams] = useSearchParams();

  useEffect(() => {
    void refreshFromServer();
  }, [refreshFromServer]);

  const rawEdit = searchParams.get('edit');
  const editId = parseEditId(rawEdit);
  const editTag = editId != null ? tags.find((tag) => tag.id === editId) ?? null : null;

  const [newName, setNewName] = useState('');
  const [newErrors, setNewErrors] = useState<string[]>([]);
  const [editName, setEditName] = useState(() => editTag?.name ?? '');
  const [editErrors, setEditErrors] = useState<string[]>([]);

  const sortedTags = useMemo(
    () =>
      [...tags].sort((a, b) => {
        const byName = a.name.localeCompare(b.name);
        return byName !== 0 ? byName : a.id - b.id;
      }),
    [tags],
  );

  const savedWords = useMemo(
    () => Object.values(wordProgress).filter((progress) => progress.status !== 'new'),
    [wordProgress],
  );

  const wordCounts = useMemo(() => {
    const counts: Record<number, number> = {};
    for (const progress of savedWords) {
      for (const tagId of progress.tagIds ?? []) {
        counts[tagId] = (counts[tagId] || 0) + 1;
      }
    }
    return counts;
  }, [savedWords]);

  const taggedWordsCount = useMemo(
    () => savedWords.filter((progress) => (progress.tagIds ?? []).length > 0).length,
    [savedWords],
  );
  const totalWordsCount = savedWords.length;

  const dueCounts = useMemo(() => dueTagCounts().tags, [dueTagCounts, wordProgress]);

  // Canonicalize invalid/missing/local-deleted edit params back to /vocab/tags.
  useEffect(() => {
    if (rawEdit === null) return;
    if (rawEdit === '' || editTag === null) {
      const next = new URLSearchParams(searchParams);
      next.delete('edit');
      setSearchParams(next, { replace: true });
    }
  }, [rawEdit, editTag, searchParams, setSearchParams]);

  useEffect(() => {
    setEditName(editTag?.name ?? '');
    setEditErrors([]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editId, editTag?.name]);

  function validateName(raw: string, exceptId?: number): string[] {
    const trimmed = raw.trim();
    const errors: string[] = [];
    if (trimmed.length < 1 || trimmed.length > 40) {
      errors.push(LENGTH_ERROR);
    } else if (
      tags.some(
        (tag) =>
          tag.id !== exceptId &&
          tag.name.trim().toLowerCase() === trimmed.toLowerCase(),
      )
    ) {
      errors.push(DUPLICATE_ERROR);
    }
    return errors;
  }

  function clearEditParam() {
    const next = new URLSearchParams(searchParams);
    next.delete('edit');
    setSearchParams(next, { replace: true });
  }

  function openEdit(tagId: number) {
    const next = new URLSearchParams(searchParams);
    next.set('edit', String(tagId));
    setSearchParams(next, { replace: true });
  }

  function handleCreate(e: FormEvent) {
    e.preventDefault();
    const errors = validateName(newName);
    setNewErrors(errors);
    if (errors.length > 0) {
      pushFlash('error', 'Could not create that tag.');
      return;
    }
    try {
      const created = createTagStrict(newName);
      setNewName('');
      setNewErrors([]);
      pushFlash('info', `Created tag "${created.name}".`);
    } catch (err: any) {
      const message =
        err?.message === 'duplicate'
          ? DUPLICATE_ERROR
          : err?.message === 'blank' || err?.message === 'too_long'
            ? LENGTH_ERROR
            : 'Could not create that tag.';
      setNewErrors([message]);
      pushFlash('error', 'Could not create that tag.');
    }
  }

  function handleRename(e: FormEvent) {
    e.preventDefault();
    if (!editTag) return;
    const errors = validateName(editName, editTag.id);
    setEditErrors(errors);
    if (errors.length > 0) {
      pushFlash('error', 'Could not rename that tag.');
      return;
    }
    try {
      const updated = updateTag(editTag.id, editName);
      clearEditParam();
      setEditErrors([]);
      pushFlash('info', `Renamed tag to "${updated.name}".`);
    } catch (err: any) {
      if (err?.message === 'not_found') {
        clearEditParam();
        pushFlash('error', 'That tag is no longer available.');
      } else if (err?.message === 'duplicate') {
        setEditErrors([DUPLICATE_ERROR]);
        pushFlash('error', 'Could not rename that tag.');
      } else if (err?.message === 'blank' || err?.message === 'too_long') {
        setEditErrors([LENGTH_ERROR]);
        pushFlash('error', 'Could not rename that tag.');
      } else {
        pushFlash('error', 'Could not rename that tag.');
      }
    }
  }

  function handleDelete(tagId: number) {
    try {
      const removed = deleteTag(tagId);
      if (editId === tagId) clearEditParam();
      pushFlash('info', `Removed "${removed.name}". Its words keep their other tags.`);
    } catch {
      if (editId === tagId) clearEditParam();
      pushFlash('error', 'That tag is no longer available.');
    }
  }

  return (
    <AppShell activeNav="vocab">
      <div id="tags-page" className="space-y-5 py-2">
        <header className="flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <p className="text-xs font-medium uppercase tracking-[0.18em] text-primary">
              Vocabulary
            </p>
            <h1 className="text-2xl font-semibold tracking-tight">Tags</h1>
            <p className="text-sm text-base-content/70">
              Tag words by class, topic, teacher, or anything else — then combine tags in review.
            </p>
          </div>
          <Link
            id="tags-back-link"
            to={languagePath(language, '/vocab')}
            className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border border-base-300 bg-base-200/60 px-3.5 py-2 text-sm font-semibold text-base-content/80 transition-all duration-150 hover:border-primary/40 hover:bg-base-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <Icon name="hero-arrow-left" className="size-4" />
            Vocabulary
          </Link>
        </header>

        <section
          id="tag-new-panel"
          className="rounded-3xl border border-primary/25 bg-gradient-to-br from-primary/10 via-base-200/70 to-base-200/40 p-5 shadow-sm"
        >
          <div className="flex items-start gap-3">
            <div className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-primary/15 text-primary">
              <Icon name="hero-tag" className="size-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-semibold tracking-tight">New tag</h2>
              <p className="mt-0.5 text-sm text-base-content/65">
                A word can have as many tags as you like. Create tags once and reuse them everywhere.
              </p>
            </div>
          </div>

          <form
            id="tag-new-form"
            onSubmit={handleCreate}
            className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-start"
          >
            <div className="min-w-0 flex-1">
              <div className="fieldset mb-2">
                <label htmlFor="tag-new-name">
                  <span className="label mb-1">Tag name</span>
                  <input
                    id="tag-new-name"
                    name="tag[name]"
                    type="text"
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="e.g. Class 5 or Teacher Mary"
                    maxLength={40}
                    autoComplete="off"
                    className="w-full input bg-base-100/60"
                  />
                </label>
              </div>
              {newErrors.length > 0 && (
                <div id="tag-new-error" role="alert" className="mt-1">
                  {newErrors.map((message) => (
                    <p key={message} className="mt-1 flex items-center gap-1.5 text-xs text-error">
                      <Icon name="hero-exclamation-circle" className="size-4" />
                      {message}
                    </p>
                  ))}
                </div>
              )}
            </div>
            <button
              id="tag-create-submit"
              type="submit"
              className="inline-flex min-h-12 shrink-0 items-center justify-center gap-1.5 rounded-2xl bg-primary px-4 py-3 text-sm font-semibold text-primary-content shadow-sm transition-all duration-150 hover:brightness-110 active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:mt-6"
            >
              <Icon name="hero-plus" className="size-5" />
              Create
            </button>
          </form>
        </section>

        <section
          id="tags-summary"
          className="grid grid-cols-2 gap-3 rounded-2xl border border-base-300/60 bg-base-200/40 p-3.5"
        >
          <div className="flex items-center gap-2.5">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-violet-500/12 text-violet-700 dark:text-violet-300">
              <Icon name="hero-tag" className="size-4" />
            </span>
            <div className="min-w-0">
              <p className="text-lg font-semibold leading-tight tabular-nums">{tags.length}</p>
              <p className="truncate text-[0.68rem] font-medium uppercase tracking-wider text-base-content/50">
                Tags
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2.5">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-sky-500/12 text-sky-700 dark:text-sky-300">
              <Icon name="hero-bookmark" className="size-4" />
            </span>
            <div className="min-w-0">
              <p className="text-lg font-semibold leading-tight tabular-nums">
                {taggedWordsCount}<span className="text-sm font-medium text-base-content/45">/{totalWordsCount}</span>
              </p>
              <p className="truncate text-[0.68rem] font-medium uppercase tracking-wider text-base-content/50">
                Tagged words
              </p>
            </div>
          </div>
        </section>

        <section id="tags-list-section" className="space-y-3">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-sm font-semibold uppercase tracking-[0.14em] text-base-content/60">
              Your tags
            </h2>
            <span
              id="tags-count"
              className="rounded-full bg-base-300/60 px-2 py-0.5 text-xs font-semibold tabular-nums text-base-content/60"
            >
              {tags.length}
            </span>
          </div>

          {tags.length === 0 && (
            <div
              id="tags-empty"
              className="rounded-3xl border border-dashed border-base-300 bg-base-200/40 p-8 text-center"
            >
              <div className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-violet-500/10 text-violet-600 dark:text-violet-300">
                <Icon name="hero-tag" className="size-6" />
              </div>
              <p className="mt-3 text-sm font-medium text-base-content/80">No tags yet</p>
              <p className="mt-1 text-sm text-base-content/60">
                Create one above, or add a new tag while importing words.
              </p>
            </div>
          )}

          {sortedTags.length > 0 && (
            <div id="tags-list" className="grid gap-3 sm:grid-cols-2">
              {sortedTags.map((tag: Tag) => {
                const editing = editId === tag.id;
                return (
                  <article
                    key={tag.id}
                    id={`tag-row-${tag.id}`}
                    className="rounded-2xl border border-base-300/70 bg-base-200/50 p-4 shadow-sm transition-all duration-150 hover:-translate-y-0.5 hover:border-primary/35 hover:bg-base-200/80 hover:shadow-md"
                  >
                    {editing ? (
                      <form
                        id={`tag-edit-form-${tag.id}`}
                        onSubmit={handleRename}
                        className="space-y-3"
                      >
                        <div className="fieldset mb-2">
                          <label htmlFor={`tag-edit-name-${tag.id}`}>
                            <span className="label mb-1">Tag name</span>
                            <input
                              id={`tag-edit-name-${tag.id}`}
                              name="tag[name]"
                              type="text"
                              value={editName}
                              onChange={(e) => setEditName(e.target.value)}
                              maxLength={40}
                              autoComplete="off"
                              className="w-full input bg-base-100/60"
                            />
                          </label>
                        </div>
                        {editErrors.length > 0 && (
                          <div id={`tag-edit-error-${tag.id}`} role="alert">
                            {editErrors.map((message) => (
                              <p
                                key={message}
                                className="mt-1 flex items-center gap-1.5 text-xs text-error"
                              >
                                <Icon name="hero-exclamation-circle" className="size-4" />
                                {message}
                              </p>
                            ))}
                          </div>
                        )}
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            id={`tag-save-${tag.id}`}
                            type="submit"
                            className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full bg-primary px-4 py-2 text-sm font-semibold text-primary-content shadow-sm transition-all duration-150 hover:brightness-110 active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                          >
                            <Icon name="hero-check" className="size-4" />
                            Save
                          </button>
                          <button
                            id={`tag-cancel-${tag.id}`}
                            type="button"
                            onClick={clearEditParam}
                            className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full border border-base-300 bg-base-100/60 px-4 py-2 text-sm font-medium text-base-content/80 transition-colors hover:bg-base-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                          >
                            Cancel
                          </button>
                          <button
                            id={`tag-delete-${tag.id}`}
                            type="button"
                            onClick={() => handleDelete(tag.id)}
                            aria-label={`Remove ${tag.name}`}
                            className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-xs font-semibold text-rose-700 transition-colors hover:bg-rose-500/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-500 dark:text-rose-300"
                          >
                            <Icon name="hero-trash" className="size-3.5" />
                            Remove
                          </button>
                        </div>
                      </form>
                    ) : (
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="flex min-w-0 flex-1 items-start gap-2.5">
                          <span
                            className={`mt-0.5 inline-flex size-8 shrink-0 items-center justify-center rounded-xl ${tagChipClass(tag)}`}
                          >
                            <Icon name="hero-tag" className="size-4" />
                          </span>
                          <div className="min-w-0 flex-1">
                            <p
                              id={`tag-name-${tag.id}`}
                              className="truncate text-base font-semibold tracking-tight"
                            >
                              {tag.name}
                            </p>
                            <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-base-content/55">
                              <span id={`tag-word-count-${tag.id}`}>
                                {wordCountLabel(wordCounts[tag.id] || 0)}
                              </span>
                              <span className="text-base-content/25">·</span>
                              <span id={`tag-due-count-${tag.id}`} className="text-primary/80">
                                {dueCountLabel(dueCounts[tag.id] || 0)}
                              </span>
                            </div>
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          <button
                            id={`tag-edit-${tag.id}`}
                            type="button"
                            onClick={() => openEdit(tag.id)}
                            aria-label={`Rename ${tag.name}`}
                            className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full border border-primary/30 bg-primary/10 px-3 py-1.5 text-xs font-semibold text-primary transition-colors hover:bg-primary/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                          >
                            <Icon name="hero-pencil-square" className="size-3.5" />
                            Rename
                          </button>
                          <button
                            id={`tag-delete-${tag.id}`}
                            type="button"
                            onClick={() => handleDelete(tag.id)}
                            aria-label={`Remove ${tag.name}`}
                            className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-xs font-semibold text-rose-700 transition-colors hover:bg-rose-500/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-500 dark:text-rose-300"
                          >
                            <Icon name="hero-trash" className="size-3.5" />
                            Remove
                          </button>
                        </div>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </AppShell>
  );
}
