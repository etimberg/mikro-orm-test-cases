import { defineEntity, p } from '@mikro-orm/core'
import { MikroORM } from '@mikro-orm/sqlite'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'

const Account = defineEntity({
  name: 'Account',
  properties: {
    id: p.integer().primary(),
    members: () => p.oneToMany(AccountMember).mappedBy('account'),
  },
})

const AccountMember = defineEntity({
  name: 'AccountMember',
  properties: {
    id: p.integer().primary(),
    userId: p.string(),
    account: () => p.manyToOne(Account).ref(),
  },
})

const Project = defineEntity({
  name: 'Project',
  properties: {
    id: p.integer().primary(),
    name: p.string(),
    account: () => p.manyToOne(Account).ref(),
  },
})

describe('ObjectCriteriaNode drops $some condition when combined with another condition on the same relation', () => {
  let orm: MikroORM
  const queries: string[] = []

  beforeAll(async () => {
    orm = await MikroORM.init({
      dbName: ':memory:',
      entities: [Account, AccountMember, Project],
      debug: ['query'],
      logger: (msg) => queries.push(msg),
    })
    await orm.schema.create()
  })

  afterAll(async () => {
    await orm.close(true)
  })

  test.each(['before', 'after'] as const)(
    'keeps $some collection condition when primary key comes %s it',
    async (order) => {
      const em = orm.em.fork()
      const account = em.create(Account, {})
      const project = em.create(Project, { name: 'Demo', account })
      await em.flush()
      em.clear()

      queries.length = 0
      const permission = { members: { $some: { userId: 'u1' } } }
      const accountFilter =
        order === 'before' ? { id: account.id, ...permission } : { ...permission, id: account.id }

      const count = await em.count(Project, { id: project.id, account: accountFilter })
      console.log(`[order=${order}] count=${count} SQL:`, queries)
      expect(count).toBe(0)
    },
  )
})
