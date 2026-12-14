/**
 * Novel Library Registry (lazy-loaded).
 * Each book lists its chapter scripts in `files` (data/books.js); they are only
 * downloaded when the book is opened. Works over https and file://.
 */
(function () {
  const books = new Map();
  const loading = new Map(); // bookId -> Promise
  const loaded = new Set();

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = src;
      s.async = false; // download in parallel, execute in order
      s.onload = () => resolve();
      s.onerror = () => reject(new Error("Không tải được " + src));
      document.head.appendChild(s);
    });
  }

  window.NOVEL_LIBRARY = {
    registerBookList(list) {
      list.forEach((meta) => {
        if (!books.has(meta.id)) books.set(meta.id, { ...meta, chapters: [] });
        else Object.assign(books.get(meta.id), meta);
      });
    },

    registerBookMeta(bookId, metaPatch) {
      if (!books.has(bookId)) books.set(bookId, { id: bookId, chapters: [], ...metaPatch });
      else Object.assign(books.get(bookId), metaPatch);
    },

    registerChapter(bookId, chapter) {
      if (!books.has(bookId)) books.set(bookId, { id: bookId, title: bookId, chapters: [] });
      const book = books.get(bookId);
      const i = book.chapters.findIndex((c) => c.id === chapter.id);
      if (i >= 0) book.chapters[i] = chapter;
      else book.chapters.push(chapter);
    },

    /** Books that can be opened (have chapter files or are already loaded). */
    getBooks() {
      return Array.from(books.values()).filter((b) => (b.files && b.files.length) || b.chapters.length);
    },

    getBook(bookId) {
      return books.get(bookId) || this.getBooks()[0] || null;
    },

    chapterCount(book) {
      if (loaded.has(book.id)) return book.chapters.length;
      return (book.files || []).filter((f) => !/\/meta\.js$/.test(f)).length;
    },

    isLoaded(bookId) {
      return loaded.has(bookId);
    },

    loadBook(bookId) {
      const book = books.get(bookId);
      if (!book) return Promise.reject(new Error("Không tìm thấy truyện"));
      if (loaded.has(bookId) || !book.files || !book.files.length) {
        loaded.add(bookId);
        return Promise.resolve(book);
      }
      if (loading.has(bookId)) return loading.get(bookId);
      const p = Promise.all(book.files.map(loadScript))
        .then(() => { loaded.add(bookId); loading.delete(bookId); return book; })
        .catch((err) => { loading.delete(bookId); book.chapters = []; throw err; });
      loading.set(bookId, p);
      return p;
    }
  };
})();