import { defineEntity, p } from '@mikro-orm/core'
import { MikroORM } from '@mikro-orm/sqlite'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'

const User = defineEntity({
  name: 'User',
  properties: {
    id: p.integer().primary(),
    name: p.string(),
  },
})

const Author = defineEntity({
  name: 'Author',
  properties: {
    id: p.integer().primary(),
    name: p.string(),
    bio: p.string().nullable(),
    editor: () => p.manyToOne(User).ref().nullable(),
    books: () => p.oneToMany(Book).mappedBy('author'),
  },
})

const Book = defineEntity({
  name: 'Book',
  properties: {
    id: p.integer().primary(),
    title: p.string(),
    subtitle: p.string().nullable(),
    author: () => p.manyToOne(Author).ref(),
  },
})

describe('refresh: true does not refresh hydrated nested relations or populated 1:m collections', () => {
  let orm: MikroORM

  beforeAll(async () => {
    orm = await MikroORM.init({
      dbName: ':memory:',
      entities: [User, Author, Book],
    })
    await orm.schema.create()
  })

  afterAll(async () => {
    await orm.close(true)
  })

  async function seed() {
    const em = orm.em.fork()
    const editor = em.create(User, { name: 'Editor' })
    const author = em.create(Author, { name: 'Initial', bio: 'Original bio', editor })
    const book = em.create(Book, { title: 'Hello', subtitle: 'Initial subtitle', author })
    await em.flush()
    em.clear()
    return { em, authorId: author.id, bookId: book.id }
  }

  test.each(['joined', 'select-in'] as const)(
    'refreshes populated ManyToOne reference including columns set to NULL (%s)',
    async (strategy) => {
      const { em, authorId, bookId } = await seed()
      await em.findOneOrFail(Book, bookId, { populate: ['author'], strategy })

      await em.nativeUpdate(Author, authorId, { name: 'Renamed', bio: null, editor: null })

      const book = await em.findOneOrFail(Book, bookId, {
        populate: ['author'],
        strategy,
        refresh: true,
      })
      expect(book.author.$.name).toBe('Renamed')
      expect(book.author.$.bio).toBeNull()
      expect(book.author.$.editor).toBeNull()
    },
  )

  test.each(['joined', 'select-in'] as const)(
    'refreshes populated OneToMany collection including columns set to NULL (%s)',
    async (strategy) => {
      const { em, authorId, bookId } = await seed()
      await em.findOneOrFail(Author, authorId, { populate: ['books'], strategy })

      await em.nativeUpdate(Book, bookId, { title: 'Edited', subtitle: null })

      const author = await em.findOneOrFail(Author, authorId, {
        populate: ['books'],
        strategy,
        refresh: true,
      })
      expect(author.books.getItems().map((b) => [b.title, b.subtitle])).toEqual([
        ['Edited', null],
      ])
    },
  )
})
