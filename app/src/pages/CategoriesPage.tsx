import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { languagePath } from '../lib/languages';
import { Link, useSearchParams } from 'react-router-dom';
import { AppShell } from '../components/AppShell';
import { Icon } from '../components/Icon';
import { useApp } from '../lib/store';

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

export function CategoriesPage() {
  const {
    categories,
    wordProgress,
    createCategoryStrict,
    updateCategory,
    deleteCategory,
    pushFlash,
    refreshFromServer, language } = useApp();
  const [searchParams, setSearchParams] = useSearchParams();

  useEffect(() => {
    void refreshFromServer();
  }, [refreshFromServer]);

  const rawEdit = searchParams.get('edit');
  const editId = parseEditId(rawEdit);
  const editCategory = editId != null ? categories.find((c) => c.id === editId) ?? null : null;

  const [newName, setNewName] = useState('');
  const [newErrors, setNewErrors] = useState<string[]>([]);
  const [editName, setEditName] = useState(() => editCategory?.name ?? '');
  const [editErrors, setEditErrors] = useState<string[]>([]);

  const sortedCategories = useMemo(
    () =>
      [...categories].sort((a, b) => {
        const byName = a.name.localeCompare(b.name);
        return byName !== 0 ? byName : a.id - b.id;
      }),
    [categories],
  );

  const wordCounts = useMemo(() => {
    const counts: Record<number, number> = {};
    for (const progress of Object.values(wordProgress)) {
      if (progress.categoryId == null) continue;
      counts[progress.categoryId] = (counts[progress.categoryId] || 0) + 1;
    }
    return counts;
  }, [wordProgress]);

  // Canonicalize invalid/missing/local-deleted edit params back to /vocab/categories.
  useEffect(() => {
    if (rawEdit === null) return;
    if (rawEdit === '' || editCategory === null) {
      const next = new URLSearchParams(searchParams);
      next.delete('edit');
      setSearchParams(next, { replace: true });
    }
  }, [rawEdit, editCategory, searchParams, setSearchParams]);

  useEffect(() => {
    setEditName(editCategory?.name ?? '');
    setEditErrors([]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editId, editCategory?.name]);

  function validateName(raw: string, exceptId?: number): string[] {
    const errors: string[] = [];
    const trimmed = raw.trim();
    if (trimmed.length < 1) {
      errors.push("can't be blank");
    } else if (trimmed.length > 40) {
      errors.push('should be at most 40 character(s)');
    }
    if (
      trimmed.length >= 1 &&
      categories.some(
        (category) =>
          category.id !== exceptId &&
          category.name.trim().toLowerCase() === trimmed.toLowerCase(),
      )
    ) {
      errors.push('has already been taken');
    }
    return errors;
  }

  function clearEditParam() {
    const next = new URLSearchParams(searchParams);
    next.delete('edit');
    setSearchParams(next, { replace: true });
  }

  function openEdit(categoryId: number) {
    const next = new URLSearchParams(searchParams);
    next.set('edit', String(categoryId));
    setSearchParams(next, { replace: true });
  }

  function handleCreate(e: FormEvent) {
    e.preventDefault();
    const errors = validateName(newName);
    setNewErrors(errors);
    if (errors.length > 0) {
      pushFlash('error', 'Could not create that category.');
      return;
    }
    try {
      const created = createCategoryStrict(newName);
      setNewName('');
      setNewErrors([]);
      pushFlash('info', `Created "${created.name}".`);
    } catch {
      setNewErrors(["can't be blank"]);
      pushFlash('error', 'Could not create that category.');
    }
  }

  function handleRename(e: FormEvent) {
    e.preventDefault();
    if (!editCategory) return;
    const errors = validateName(editName, editCategory.id);
    setEditErrors(errors);
    if (errors.length > 0) {
      pushFlash('error', 'Could not rename that category.');
      return;
    }
    try {
      const updated = updateCategory(editCategory.id, editName);
      clearEditParam();
      setEditErrors([]);
      pushFlash('info', `Renamed category to "${updated.name}".`);
    } catch (err: any) {
      if (err?.message === 'not_found') {
        clearEditParam();
        pushFlash('error', 'That category is no longer available.');
      } else {
        pushFlash('error', 'Could not rename that category.');
      }
    }
  }

  function handleDelete(categoryId: number) {
    try {
      const removed = deleteCategory(categoryId);
      if (editId === categoryId) clearEditParam();
      pushFlash('info', `Removed "${removed.name}". Its words are now uncategorized.`);
    } catch {
      if (editId === categoryId) clearEditParam();
      pushFlash('error', 'That category is no longer available.');
    }
  }

  return (
    <AppShell activeNav="vocab">
      <div id="categories-page" className="space-y-5 py-2">
        <header className="flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <p className="text-xs font-medium uppercase tracking-[0.18em] text-primary">
              Vocabulary
            </p>
            <h1 className="text-2xl font-semibold tracking-tight">Categories</h1>
            <p className="text-sm text-base-content/70">
              Create, rename, or remove categories to keep your words organized.
            </p>
          </div>
          <Link
            id="categories-back-link"
            to={languagePath(language, '/vocab')}
            className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border border-base-300 bg-base-200/60 px-3.5 py-2 text-sm font-semibold text-base-content/80 transition-all duration-150 hover:border-primary/40 hover:bg-base-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <Icon name="hero-arrow-left" className="size-4" />
            Vocabulary
          </Link>
        </header>

        <section
          id="category-new-panel"
          className="rounded-3xl border border-primary/25 bg-base-200/60 p-5 shadow-sm"
        >
          <div className="flex items-start gap-3">
            <div className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-primary/15 text-primary">
              <Icon name="hero-folder-plus" className="size-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-semibold tracking-tight">New category</h2>
              <p className="mt-0.5 text-sm text-base-content/65">
                Group related words together, then filter or review by category.
              </p>
            </div>
          </div>

          <form
            id="category-new-form"
            onSubmit={handleCreate}
            className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-start"
          >
            <div className="min-w-0 flex-1">
              <div className="fieldset mb-2">
                <label htmlFor="category-new-name">
                  <span className="label mb-1">Category name</span>
                  <input
                    id="category-new-name"
                    name="category[name]"
                    type="text"
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="e.g. Lesson 1"
                    maxLength={40}
                    autoComplete="off"
                    className="w-full input bg-base-100/60"
                  />
                </label>
              </div>
              {newErrors.length > 0 && (
                <div id="category-new-error" role="alert" className="mt-1">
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
              id="category-create-submit"
              type="submit"
              className="inline-flex min-h-12 shrink-0 items-center justify-center gap-1.5 rounded-2xl bg-primary px-4 py-3 text-sm font-semibold text-primary-content shadow-sm transition-all duration-150 hover:brightness-110 active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:mt-6"
            >
              <Icon name="hero-plus" className="size-5" />
              Create
            </button>
          </form>
        </section>

        <section id="categories-list-section" className="space-y-3">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-sm font-semibold uppercase tracking-[0.14em] text-base-content/60">
              Your categories
            </h2>
            <span
              id="categories-count"
              className="rounded-full bg-base-300/60 px-2 py-0.5 text-xs font-semibold tabular-nums text-base-content/60"
            >
              {categories.length}
            </span>
          </div>

          {categories.length === 0 && (
            <div
              id="categories-empty"
              className="rounded-2xl border border-dashed border-base-300 bg-base-200/40 p-8 text-center"
            >
              <div className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-base-300/50 text-base-content/50">
                <Icon name="hero-folder" className="size-6" />
              </div>
              <p className="mt-3 text-sm font-medium text-base-content/80">No categories yet</p>
              <p className="mt-1 text-sm text-base-content/60">
                Create one above, or add a new category while importing words.
              </p>
            </div>
          )}

          {sortedCategories.length > 0 && (
            <div id="categories-list" className="space-y-3">
              {sortedCategories.map((category) => {
                const editing = editId === category.id;
                return (
                  <article
                    key={category.id}
                    id={`category-row-${category.id}`}
                    className="rounded-2xl border border-base-300/70 bg-base-200/50 p-4 shadow-sm transition-colors duration-150 hover:border-primary/35 hover:bg-base-200/80"
                  >
                    {editing ? (
                      <form
                        id={`category-edit-form-${category.id}`}
                        onSubmit={handleRename}
                        className="space-y-3"
                      >
                        <div className="fieldset mb-2">
                          <label htmlFor={`category-edit-name-${category.id}`}>
                            <span className="label mb-1">Category name</span>
                            <input
                              id={`category-edit-name-${category.id}`}
                              name={`category[name]`}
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
                          <div id={`category-edit-error-${category.id}`} role="alert">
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
                            id={`category-save-${category.id}`}
                            type="submit"
                            className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full bg-primary px-4 py-2 text-sm font-semibold text-primary-content shadow-sm transition-all duration-150 hover:brightness-110 active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                          >
                            <Icon name="hero-check" className="size-4" />
                            Save
                          </button>
                          <button
                            id={`category-cancel-${category.id}`}
                            type="button"
                            onClick={clearEditParam}
                            className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full border border-base-300 bg-base-100/60 px-4 py-2 text-sm font-medium text-base-content/80 transition-colors hover:bg-base-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                          >
                            Cancel
                          </button>
                          <button
                            id={`category-delete-${category.id}`}
                            type="button"
                            onClick={() => handleDelete(category.id)}
                            aria-label={`Remove ${category.name}`}
                            className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-xs font-semibold text-rose-700 transition-colors hover:bg-rose-500/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-500 dark:text-rose-300"
                          >
                            <Icon name="hero-trash" className="size-3.5" />
                            Remove
                          </button>
                        </div>
                      </form>
                    ) : (
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <p
                            id={`category-name-${category.id}`}
                            className="truncate text-base font-semibold tracking-tight"
                          >
                            {category.name}
                          </p>
                          <p
                            id={`category-word-count-${category.id}`}
                            className="mt-0.5 text-xs text-base-content/55"
                          >
                            {wordCountLabel(wordCounts[category.id] || 0)}
                          </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          <button
                            id={`category-edit-${category.id}`}
                            type="button"
                            onClick={() => openEdit(category.id)}
                            aria-label={`Rename ${category.name}`}
                            className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full border border-primary/30 bg-primary/10 px-3 py-1.5 text-xs font-semibold text-primary transition-colors hover:bg-primary/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                          >
                            <Icon name="hero-pencil-square" className="size-3.5" />
                            Rename
                          </button>
                          <button
                            id={`category-delete-${category.id}`}
                            type="button"
                            onClick={() => handleDelete(category.id)}
                            aria-label={`Remove ${category.name}`}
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
