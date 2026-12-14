/**
 * Offline-safe Novel Library Registry
 * Allows splitting each series and each chapter into individual .js files
 * so index.html works directly via file:// without CORS errors.
 */
(function () {
  const books = new Map();

  window.NOVEL_LIBRARY = {
    registerBookList(list) {
      list.forEach((meta) => {
        if (!books.has(meta.id)) {
          books.set(meta.id, { ...meta, chapters: [] });
        } else {
          Object.assign(books.get(meta.id), meta);
        }
      });
    },

    registerBookMeta(bookId, metaPatch) {
      if (!books.has(bookId)) {
        books.set(bookId, { id: bookId, chapters: [], ...metaPatch });
      } else {
        Object.assign(books.get(bookId), metaPatch);
      }
    },

    registerChapter(bookId, chapter) {
      if (!books.has(bookId)) {
        books.set(bookId, { id: bookId, title: bookId, chapters: [] });
      }
      const book = books.get(bookId);
      const existingIdx = book.chapters.findIndex((c) => c.id === chapter.id);
      if (existingIdx >= 0) {
        book.chapters[existingIdx] = chapter;
      } else {
        book.chapters.push(chapter);
      }
    },

    getBooks() {
      return Array.from(books.values());
    },

    getBook(bookId) {
      return books.get(bookId) || this.getBooks()[0] || null;
    }
  };
})();
