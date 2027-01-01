import {
  type SchedulerJob,
  SchedulerJobFlags,
  flushOnAppMount,
  flushPostFlushCbs,
  flushPreFlushCbs,
  nextTick,
  queueJob,
  queuePostFlushCb,
} from '../src/scheduler'

describe('scheduler', () => {
  it('nextTick', async () => {
    const calls: string[] = []
    const dummyThen = Promise.resolve().then()
    const job1 = () => {
      calls.push('job1')
    }
    const job2 = () => {
      calls.push('job2')
    }
    nextTick(job1)
    job2()

    expect(calls.length).toBe(1)
    await dummyThen
    // job1 will be pushed in nextTick
    expect(calls.length).toBe(2)
    expect(calls).toMatchObject(['job2', 'job1'])
  })

  describe('queueJob', () => {
    it('basic usage', async () => {
      const calls: string[] = []
      const job1 = () => {
        calls.push('job1')
      }
      const job2 = () => {
        calls.push('job2')
      }
      queueJob(job1)
      queueJob(job2)
      expect(calls).toEqual([])
      await nextTick()
      expect(calls).toEqual(['job1', 'job2'])
    })

    it("should insert jobs in ascending order of job's id when flushing", async () => {
      const calls: string[] = []
      const job1 = () => {
        calls.push('job1')

        queueJob(job2, 10)
        queueJob(job3, 1)
      }

      const job2 = () => {
        calls.push('job2')
        queueJob(job4)
        queueJob(job5)
      }

      const job3 = () => {
        calls.push('job3')
      }

      const job4 = () => {
        calls.push('job4')
      }

      const job5 = () => {
        calls.push('job5')
      }

      queueJob(job1)

      expect(calls).toEqual([])
      await nextTick()
      expect(calls).toEqual(['job1', 'job3', 'job2', 'job4', 'job5'])
    })

    it('should dedupe queued jobs', async () => {
      const calls: string[] = []
      const job1 = () => {
        calls.push('job1')
      }
      const job2 = () => {
        calls.push('job2')
      }
      queueJob(job1)
      queueJob(job2)
      queueJob(job1)
      queueJob(job2)
      expect(calls).toEqual([])
      await nextTick()
      expect(calls).toEqual(['job1', 'job2'])
    })

    it('queueJob while flushing', async () => {
      const calls: string[] = []
      const job1 = () => {
        calls.push('job1')
        // job2 will be executed after job1 at the same tick
        queueJob(job2)
      }
      const job2 = () => {
        calls.push('job2')
      }
      queueJob(job1)

      await nextTick()
      expect(calls).toEqual(['job1', 'job2'])
    })

    it('keeps the backing queue length bounded when splicing jobs after flush', async () => {
      const splicedQueueLengths: number[] = []
      const originalSplice = Array.prototype.splice
      const spliceSpy = vi
        .spyOn(Array.prototype, 'splice')
        .mockImplementation(function (
          this: unknown[],
          ...args: [start: number, deleteCount?: number, ...items: unknown[]]
        ) {
          const job = args[2]
          if (
            args[1] === 0 &&
            typeof job === 'function' &&
            (job as SchedulerJob).order !== undefined
          ) {
            splicedQueueLengths.push(this.length)
          }
          return originalSplice.apply(this, args as any)
        })

      try {
        for (let i = 0; i < 5; i++) {
          queueJob(() => {}, i)
        }
        await nextTick()

        for (let i = 0; i < 3; i++) {
          queueJob(() => {}, 2)
          queueJob(() => {}, 1)
          await nextTick()
        }
      } finally {
        spliceSpy.mockRestore()
      }

      expect(splicedQueueLengths).toEqual([1, 1, 1])
    })

    it('keeps the order of jobs of one component at large ids and orders', async () => {
      const calls: number[] = []
      const queue = (id: number, order: number) =>
        queueJob(() => calls.push(order), id, false, order)
      // a component that has created many effects
      queue(1, 1e8 + 1)
      queue(1, 1e8)
      // a component created late in a long-running app
      queue(2 ** 30, 4001)
      queue(2 ** 30, 4000)
      await nextTick()
      expect(calls).toEqual([1e8, 1e8 + 1, 4000, 4001])
    })

    // the field costs memory on every job that carries it
    it('leaves jobs queued without a sub-order untagged', async () => {
      const job = () => {}
      const cb = () => {}
      queueJob(job, 1)
      queuePostFlushCb(cb)
      await nextTick()
      expect('subOrder' in job).toBe(false)
      expect('subOrder' in cb).toBe(false)
    })
  })

  describe('pre flush jobs', () => {
    it('queueJob inside preFlushCb', async () => {
      const calls: string[] = []
      const job1 = () => {
        calls.push('job1')
      }
      const cb1: SchedulerJob = () => {
        // queueJob in postFlushCb
        calls.push('cb1')
        queueJob(job1)
      }

      queueJob(cb1, undefined, true)
      await nextTick()
      expect(calls).toEqual(['cb1', 'job1'])
    })

    it('queueJob & preFlushCb inside preFlushCb', async () => {
      const calls: string[] = []
      const job1 = () => {
        calls.push('job1')
      }

      const cb1: SchedulerJob = () => {
        calls.push('cb1')
        queueJob(job1, 1)
        // cb2 should execute before the job
        queueJob(cb2, 1, true)
        queueJob(cb3, 1, true)
      }

      const cb2: SchedulerJob = () => {
        calls.push('cb2')
      }
      const cb3: SchedulerJob = () => {
        calls.push('cb3')
      }

      queueJob(cb1, undefined, true)
      await nextTick()
      expect(calls).toEqual(['cb1', 'cb2', 'cb3', 'job1'])
    })

    it('should insert jobs after pre jobs with the same id', async () => {
      const calls: string[] = []
      const job1: SchedulerJob = () => {
        calls.push('job1')
      }
      const job2: SchedulerJob = () => {
        calls.push('job2')
        queueJob(job5, 2)
        queueJob(job6, 2, true)
      }
      const job3: SchedulerJob = () => {
        calls.push('job3')
      }
      const job4: SchedulerJob = () => {
        calls.push('job4')
      }
      const job5: SchedulerJob = () => {
        calls.push('job5')
      }
      const job6: SchedulerJob = () => {
        calls.push('job6')
      }

      // We need several jobs to test this properly, otherwise
      // findInsertionIndex can yield the correct index by chance
      queueJob(job4, 3, true)
      queueJob(job2, 2, true)
      queueJob(job3, 2, true)
      queueJob(job1, 1, true)

      await nextTick()
      expect(calls).toEqual(['job1', 'job2', 'job3', 'job6', 'job5', 'job4'])
    })

    it('preFlushCb inside queueJob', async () => {
      const calls: string[] = []
      const job1 = () => {
        // the only case where a pre-flush cb can be queued inside a job is
        // when updating the props of a child component. This is handled
        // directly inside `updateComponentPreRender` to avoid non atomic
        // cb triggers (#1763)
        queueJob(cb1, undefined, true)
        queueJob(cb2, undefined, true)
        flushPreFlushCbs()
        calls.push('job1')
      }
      const cb1: SchedulerJob = () => {
        calls.push('cb1')
        // a cb triggers its parent job, which should be skipped
        queueJob(job1)
      }
      const cb2: SchedulerJob = () => {
        calls.push('cb2')
      }

      queueJob(job1)
      await nextTick()
      expect(calls).toEqual(['cb1', 'cb2', 'job1'])
    })

    it('should insert pre jobs without ids first during flushing', async () => {
      const calls: string[] = []
      const job1: SchedulerJob = () => {
        calls.push('job1')
        queueJob(job3, undefined, true)
        queueJob(job4, undefined, true)
      }
      // job1 has no id
      const job2: SchedulerJob = () => {
        calls.push('job2')
      }
      const job3: SchedulerJob = () => {
        calls.push('job3')
      }
      // job3 has no id
      const job4: SchedulerJob = () => {
        calls.push('job4')
      }
      // job4 has no id

      queueJob(job1, undefined, true)
      queueJob(job2, 1, true)
      await nextTick()
      expect(calls).toEqual(['job1', 'job3', 'job4', 'job2'])
    })

    // #3806
    it('queue preFlushCb inside postFlushCb', async () => {
      const spy = vi.fn()
      const cb: SchedulerJob = () => spy()
      queuePostFlushCb(() => {
        queueJob(cb, undefined, true)
      })
      await nextTick()
      expect(spy).toHaveBeenCalled()
    })
  })

  describe('queuePostFlushCb', () => {
    it('basic usage', async () => {
      const calls: string[] = []
      const cb1 = () => {
        calls.push('cb1')
      }
      const cb2 = () => {
        calls.push('cb2')
      }
      const cb3 = () => {
        calls.push('cb3')
      }

      queuePostFlushCb([cb1, cb2])
      queuePostFlushCb(cb3)

      expect(calls).toEqual([])
      await nextTick()
      expect(calls).toEqual(['cb1', 'cb2', 'cb3'])
    })

    it('should not overflow the call stack with a very large cb array', async () => {
      // a suspense boundary can buffer an unbounded number of post effects
      // while pending (e.g. a large tree re-rendering under it) and flush them
      // all at once on resolve - spreading such an array into push() throws
      // RangeError: Maximum call stack size exceeded
      let called = 0
      const cbs: SchedulerJob[] = []
      for (let i = 0; i < 1000000; i++) {
        cbs.push(() => {
          called++
        })
      }

      queuePostFlushCb(cbs)
      await nextTick()
      expect(called).toBe(1000000)
    })

    it('should not overflow the call stack when merging a very large cb array into an active flush', async () => {
      // same as above, but the large array is queued while a post flush is
      // already in progress, exercising the merge into activePostFlushCbs
      // inside a nested flushPostFlushCbs call
      let called = 0
      const cbs: SchedulerJob[] = []
      for (let i = 0; i < 1000000; i++) {
        cbs.push(() => {
          called++
        })
      }

      queuePostFlushCb(() => {
        queuePostFlushCb(cbs)
        flushPostFlushCbs()
      })
      await nextTick()
      expect(called).toBe(1000000)
    })

    it('should dedupe queued postFlushCb', async () => {
      const calls: string[] = []
      const cb1 = () => {
        calls.push('cb1')
      }
      const cb2 = () => {
        calls.push('cb2')
      }
      const cb3 = () => {
        calls.push('cb3')
      }

      queuePostFlushCb([cb1, cb2])
      queuePostFlushCb(cb3)

      queuePostFlushCb([cb1, cb3])
      queuePostFlushCb(cb2)

      expect(calls).toEqual([])
      await nextTick()
      expect(calls).toEqual(['cb1', 'cb2', 'cb3'])
    })

    it('should run cbs with a negative id first, in id order', async () => {
      const calls: string[] = []
      const job = (name: string) => () => {
        calls.push(name)
      }
      const ref1 = job('ref1')
      const ref2 = job('ref2')

      queuePostFlushCb(job('cb3'), 3)
      queuePostFlushCb(ref1, -1)
      queuePostFlushCb(job('cb1'), 1)
      queuePostFlushCb(job('select1'), -2)
      queuePostFlushCb(ref2, -1)
      queuePostFlushCb(job('cb'))
      queuePostFlushCb([job('hook1a'), job('hook1b')], 1)
      queuePostFlushCb(job('select2'), -2)
      queuePostFlushCb(ref1, -1)

      await nextTick()
      expect(calls).toEqual([
        'select1',
        'select2',
        'ref1',
        'ref2',
        'cb1',
        'hook1a',
        'hook1b',
        'cb3',
        'cb',
      ])
    })

    it('should keep cbs with a negative id queued before an app mount', async () => {
      const calls: string[] = []
      queuePostFlushCb(() => calls.push('ref before'), -1)
      queuePostFlushCb(() => calls.push('cb before'), 1)

      flushOnAppMount(() => {
        queuePostFlushCb(() => calls.push('ref'), -1)
        queuePostFlushCb(() => calls.push('cb'), 2)
      }, 2)
      expect(calls).toEqual(['ref', 'cb'])

      await nextTick()
      expect(calls).toEqual(['ref', 'cb', 'ref before', 'cb before'])
    })

    it('queuePostFlushCb while flushing', async () => {
      const calls: string[] = []
      const cb1 = () => {
        calls.push('cb1')
        // cb2 will be executed after cb1 at the same tick
        queuePostFlushCb(cb2)
      }
      const cb2 = () => {
        calls.push('cb2')
      }
      queuePostFlushCb(cb1)

      await nextTick()
      expect(calls).toEqual(['cb1', 'cb2'])
    })
  })

  describe('queueJob w/ queuePostFlushCb', () => {
    it('queueJob inside postFlushCb', async () => {
      const calls: string[] = []
      const job1 = () => {
        calls.push('job1')
      }
      const cb1 = () => {
        // queueJob in postFlushCb
        calls.push('cb1')
        queueJob(job1)
      }

      queuePostFlushCb(cb1)
      await nextTick()
      expect(calls).toEqual(['cb1', 'job1'])
    })

    it('queueJob & postFlushCb inside postFlushCb', async () => {
      const calls: string[] = []
      const job1 = () => {
        calls.push('job1')
      }
      const cb1 = () => {
        calls.push('cb1')
        queuePostFlushCb(cb2)
        // job1 will executed before cb2
        // Job has higher priority than postFlushCb
        queueJob(job1)
      }
      const cb2 = () => {
        calls.push('cb2')
      }

      queuePostFlushCb(cb1)
      await nextTick()
      expect(calls).toEqual(['cb1', 'job1', 'cb2'])
    })

    it('postFlushCb inside queueJob', async () => {
      const calls: string[] = []
      const job1 = () => {
        calls.push('job1')
        // postFlushCb in queueJob
        queuePostFlushCb(cb1)
      }
      const cb1 = () => {
        calls.push('cb1')
      }

      queueJob(job1)
      await nextTick()
      expect(calls).toEqual(['job1', 'cb1'])
    })

    it('queueJob & postFlushCb inside queueJob', async () => {
      const calls: string[] = []
      const job1 = () => {
        calls.push('job1')
        // cb1 will executed after job2
        // Job has higher priority than postFlushCb
        queuePostFlushCb(cb1)
        queueJob(job2)
      }
      const job2 = () => {
        calls.push('job2')
      }
      const cb1 = () => {
        calls.push('cb1')
      }

      queueJob(job1)
      await nextTick()
      expect(calls).toEqual(['job1', 'job2', 'cb1'])
    })

    it('nested queueJob w/ postFlushCb', async () => {
      const calls: string[] = []
      const job1 = () => {
        calls.push('job1')

        queuePostFlushCb(cb1)
        queueJob(job2)
      }
      const job2 = () => {
        calls.push('job2')
        queuePostFlushCb(cb2)
      }
      const cb1 = () => {
        calls.push('cb1')
      }
      const cb2 = () => {
        calls.push('cb2')
      }

      queueJob(job1)
      await nextTick()
      expect(calls).toEqual(['job1', 'job2', 'cb1', 'cb2'])
    })

    test('jobs added during post flush are ordered correctly', async () => {
      const calls: string[] = []

      const job1: SchedulerJob = () => {
        calls.push('job1')
      }
      const job2: SchedulerJob = () => {
        calls.push('job2')
      }

      queuePostFlushCb(() => {
        queueJob(job2, 2)
        queueJob(job1, 1)
      })

      await nextTick()

      expect(calls).toEqual(['job1', 'job2'])
    })
  })

  test('sort job based on id', async () => {
    const calls: string[] = []
    const job1 = () => calls.push('job1')
    // job1 has no id
    const job2 = () => calls.push('job2')
    const job3 = () => calls.push('job3')
    const job4: SchedulerJob = () => calls.push('job4')
    const job5: SchedulerJob = () => calls.push('job5')
    // job5 has no id

    queueJob(job1)
    queueJob(job2, 2)
    queueJob(job3, 1)
    queueJob(job4, 2, true)
    queueJob(job5, undefined, true)
    await nextTick()
    expect(calls).toEqual(['job5', 'job3', 'job4', 'job2', 'job1'])
  })

  test('sort SchedulerCbs based on id', async () => {
    const calls: string[] = []
    const cb1 = () => calls.push('cb1')
    // cb1 has no id
    const cb2 = () => calls.push('cb2')
    const cb3 = () => calls.push('cb3')

    queuePostFlushCb(cb1)
    queuePostFlushCb(cb2, 2)
    queuePostFlushCb(cb3, 1)
    await nextTick()
    expect(calls).toEqual(['cb3', 'cb2', 'cb1'])
  })

  // #1595
  test('avoid duplicate postFlushCb invocation', async () => {
    const calls: string[] = []
    const cb1 = () => {
      calls.push('cb1')
      queuePostFlushCb(cb2)
    }
    const cb2 = () => {
      calls.push('cb2')
    }
    queuePostFlushCb(cb1)
    queuePostFlushCb(cb2)
    await nextTick()
    expect(calls).toEqual(['cb1', 'cb2'])
  })

  test('nextTick should capture scheduler flush errors', async () => {
    const err = new Error('test')
    queueJob(() => {
      throw err
    })
    try {
      await nextTick()
    } catch (e: any) {
      expect(e).toBe(err)
    }
    expect(
      `Unhandled error during execution of scheduler flush`,
    ).toHaveBeenWarned()

    // this one should no longer error
    await nextTick()
  })

  test('flushOnAppMount error recovery', () => {
    const err = new Error('test')
    let shouldThrow = true

    const job1: SchedulerJob = vi.fn(() => {
      if (shouldThrow) {
        shouldThrow = false
        throw err
      }
    })

    queuePostFlushCb(job1)

    try {
      flushOnAppMount(() => {})
    } catch (e: any) {
      expect(e).toBe(err)
    }

    expect(job1).toHaveBeenCalledTimes(1)

    queuePostFlushCb(job1)

    flushOnAppMount(() => {})

    expect(job1).toHaveBeenCalledTimes(2)
  })

  test('pre jobs can be re-queued after an error', () => {
    const err = new Error('test')
    let shouldThrow = true

    const job1: SchedulerJob = vi.fn(() => {
      if (shouldThrow) {
        shouldThrow = false
        throw err
      }
    })
    const job2: SchedulerJob = vi.fn()

    queueJob(job1, undefined, true)
    queueJob(job2, undefined, true)

    try {
      flushPreFlushCbs()
    } catch (e: any) {
      expect(e).toBe(err)
    }

    expect(job1).toHaveBeenCalledTimes(1)
    expect(job2).toHaveBeenCalledTimes(0)

    queueJob(job1, undefined, true)
    queueJob(job2, undefined, true)

    flushPreFlushCbs()

    expect(job1).toHaveBeenCalledTimes(2)
    expect(job2).toHaveBeenCalledTimes(1)
  })

  test('jobs can be re-queued after an error', async () => {
    const err = new Error('test')
    let shouldThrow = true

    const job1: SchedulerJob = vi.fn(() => {
      if (shouldThrow) {
        shouldThrow = false
        throw err
      }
    })
    const job2: SchedulerJob = vi.fn()

    queueJob(job1, 1)
    queueJob(job2, 2)

    try {
      await nextTick()
    } catch (e: any) {
      expect(e).toBe(err)
    }
    expect(
      `Unhandled error during execution of scheduler flush`,
    ).toHaveBeenWarned()

    expect(job1).toHaveBeenCalledTimes(1)
    expect(job2).toHaveBeenCalledTimes(0)

    queueJob(job1, 1)
    queueJob(job2, 2)

    await nextTick()

    expect(job1).toHaveBeenCalledTimes(2)
    expect(job2).toHaveBeenCalledTimes(1)
  })

  test('post jobs can be re-queued after an error', async () => {
    const err = new Error('test')
    let shouldThrow = true

    const job1: SchedulerJob = vi.fn(() => {
      if (shouldThrow) {
        shouldThrow = false
        throw err
      }
    })
    const job2: SchedulerJob = vi.fn()

    queuePostFlushCb(job1, 1)
    queuePostFlushCb(job2, 2)

    try {
      await nextTick()
    } catch (e: any) {
      expect(e).toBe(err)
    }

    expect(job1).toHaveBeenCalledTimes(1)
    expect(job2).toHaveBeenCalledTimes(0)

    queuePostFlushCb(job1, 1)
    queuePostFlushCb(job2, 2)

    await nextTick()

    expect(job1).toHaveBeenCalledTimes(2)
    expect(job2).toHaveBeenCalledTimes(1)
  })

  test('post job error should not leave newly queued main jobs pending', async () => {
    const calls: string[] = []

    const job2: SchedulerJob = () => {
      calls.push('job2')
    }

    const job1: SchedulerJob = () => {
      queueJob(job2, 2)
      throw new Error('test')
    }

    queuePostFlushCb(job1, 1)

    await expect(nextTick()).rejects.toThrow('test')
    await nextTick()
    expect(calls).toEqual(['job2'])
  })

  test('should prevent self-triggering jobs by default', async () => {
    let count = 0
    const job = () => {
      if (count < 3) {
        count++
        queueJob(job)
      }
    }
    queueJob(job)
    await nextTick()
    // only runs once - a job cannot queue itself
    expect(count).toBe(1)
  })

  test('should allow explicitly marked jobs to trigger itself', async () => {
    // normal job
    let count = 0
    const job: SchedulerJob = () => {
      if (count < 3) {
        count++
        queueJob(job)
      }
    }
    job.flags! |= SchedulerJobFlags.ALLOW_RECURSE
    queueJob(job)
    await nextTick()
    expect(count).toBe(3)

    // post cb
    const cb: SchedulerJob = () => {
      if (count < 5) {
        count++
        queuePostFlushCb(cb)
      }
    }
    cb.flags! |= SchedulerJobFlags.ALLOW_RECURSE
    queuePostFlushCb(cb)
    await nextTick()
    expect(count).toBe(5)
  })

  test('recursive jobs can only be queued once non-recursively', async () => {
    const job: SchedulerJob = vi.fn()
    job.flags = SchedulerJobFlags.ALLOW_RECURSE

    queueJob(job, 1)
    queueJob(job, 1)

    await nextTick()

    expect(job).toHaveBeenCalledTimes(1)
  })

  test('recursive jobs can only be queued once recursively', async () => {
    let recurse = true

    const job: SchedulerJob = vi.fn(() => {
      if (recurse) {
        queueJob(job, 1)
        queueJob(job, 1)
        recurse = false
      }
    })
    job.flags = SchedulerJobFlags.ALLOW_RECURSE

    queueJob(job, 1)

    await nextTick()

    expect(job).toHaveBeenCalledTimes(2)
  })

  test(`recursive jobs can't be re-queued by other jobs`, async () => {
    let recurse = true

    const job1: SchedulerJob = () => {
      if (recurse) {
        // job2 is already queued, so this shouldn't do anything
        queueJob(job2, 2)
        recurse = false
      }
    }
    const job2: SchedulerJob = vi.fn(() => {
      if (recurse) {
        queueJob(job1, 1)
        queueJob(job2, 2)
      }
    })
    job2.flags = SchedulerJobFlags.ALLOW_RECURSE

    queueJob(job2, 2)

    await nextTick()

    expect(job2).toHaveBeenCalledTimes(2)
  })

  test(`recursive post jobs can't be re-queued by other jobs`, async () => {
    let recurse = true

    const job1: SchedulerJob = () => {
      if (recurse) {
        // job2 is already queued, so this shouldn't do anything
        queuePostFlushCb(job2, 2)
        recurse = false
      }
    }
    const job2: SchedulerJob = vi.fn(() => {
      if (recurse) {
        queuePostFlushCb(job1, 1)
        queuePostFlushCb(job2, 2)
      }
    })
    job2.flags = SchedulerJobFlags.ALLOW_RECURSE

    queuePostFlushCb(job2, 2)

    await nextTick()

    expect(job2).toHaveBeenCalledTimes(2)
  })

  test('jobs are de-duplicated correctly when calling flushPreFlushCbs', async () => {
    let recurse = true

    const job1: SchedulerJob = vi.fn(() => {
      queueJob(job3, 3, true)
      queueJob(job3, 3, true)
      flushPreFlushCbs()
    })

    const job2: SchedulerJob = vi.fn(() => {
      if (recurse) {
        // job2 does not allow recurse, so this shouldn't do anything
        queueJob(job2, 2, true)

        // job3 is already queued, so this shouldn't do anything
        queueJob(job3, 3, true)
        recurse = false
      }
    })

    const job3: SchedulerJob = vi.fn(() => {
      if (recurse) {
        queueJob(job2, 2, true)
        queueJob(job3, 3, true)

        // The jobs are already queued, so these should have no effect
        queueJob(job2, 2, true)
        queueJob(job3, 3, true)
      }
    })
    job3.flags = SchedulerJobFlags.ALLOW_RECURSE

    queueJob(job1, 1, true)

    await nextTick()

    expect(job1).toHaveBeenCalledTimes(1)
    expect(job2).toHaveBeenCalledTimes(1)
    expect(job3).toHaveBeenCalledTimes(2)
  })

  // #1947 flushPostFlushCbs should handle nested calls
  // e.g. app.mount inside app.mount
  test('flushPostFlushCbs', async () => {
    let count = 0

    const queueAndFlush = (hook: Function) => {
      queuePostFlushCb(hook)
      flushPostFlushCbs()
    }

    queueAndFlush(() => {
      queueAndFlush(() => {
        count++
      })
    })

    await nextTick()
    expect(count).toBe(1)
  })

  // #910
  test('should not run stopped reactive effects', async () => {
    const spy = vi.fn()

    // simulate parent component that toggles child
    const job1 = () => {
      // @ts-expect-error
      job2.flags! |= SchedulerJobFlags.DISPOSED
    }
    // simulate child that's triggered by the same reactive change that
    // triggers its toggle
    const job2 = () => spy()
    expect(spy).toHaveBeenCalledTimes(0)

    queueJob(job1)
    queueJob(job2)
    await nextTick()

    // should not be called
    expect(spy).toHaveBeenCalledTimes(0)
  })

  test('flushOnAppMount recovers from a throwing pre job', async () => {
    const err = new Error('test')
    let shouldThrow = true
    const job: SchedulerJob = vi.fn(() => {
      if (shouldThrow) {
        shouldThrow = false
        throw err
      }
    })
    job.flags = SchedulerJobFlags.ALLOW_RECURSE

    expect(() => flushOnAppMount(() => queueJob(job, 0, true), 0)).toThrow(err)
    expect(job).toHaveBeenCalledTimes(1)

    // the next root render must still flush synchronously
    flushOnAppMount(() => queueJob(job, 0, true), 0)
    expect(job).toHaveBeenCalledTimes(2)
    await nextTick()
  })

  it('flushPreFlushCbs inside a pre job', async () => {
    const spy = vi.fn()
    const job: SchedulerJob = () => {
      spy()
      flushPreFlushCbs()
    }
    queueJob(job, undefined, true)
    await nextTick()
    expect(spy).toHaveBeenCalledTimes(1)
  })

  test('flushPreFlushCbs inside a post job', async () => {
    const calls: string[] = []
    const callsAfterFlush: string[] = []

    const job1: SchedulerJob = () => {
      calls.push('job1')
    }

    const job2: SchedulerJob = () => {
      calls.push('job2')
    }

    queuePostFlushCb(() => {
      queueJob(job2, 2, true)
      queueJob(job1, 1, true)

      // e.g. nested app.mount() call
      flushPreFlushCbs()
      callsAfterFlush.push(...calls)
    })

    await nextTick()

    expect(callsAfterFlush).toEqual(['job1', 'job2'])
    expect(calls).toEqual(['job1', 'job2'])
  })

  it('nextTick should return promise', async () => {
    const fn = vi.fn(() => {
      return 1
    })

    const p = nextTick(fn)

    expect(p).toBeInstanceOf(Promise)
    expect(await p).toBe(1)
    expect(fn).toHaveBeenCalledTimes(1)
  })

  // #10003
  test('nested flushPostFlushCbs', async () => {
    const calls: string[] = []
    const cb1 = () => calls.push('cb1')
    // cb1 has no id
    const cb2 = () => calls.push('cb2')
    const queueAndFlush = (hook: Function) => {
      queuePostFlushCb(hook)
      flushPostFlushCbs()
    }

    queueAndFlush(() => {
      queuePostFlushCb(cb1)
      queuePostFlushCb(cb2, -1)
      flushPostFlushCbs()
    })

    await nextTick()
    expect(calls).toEqual(['cb2', 'cb1'])
  })

  test('error in postFlush cb should not cause nextTick to stuck in rejected state forever', async () => {
    queuePostFlushCb(() => {
      throw 'err'
    })
    await expect(nextTick).rejects.toThrow('err')
    await expect(nextTick()).resolves.toBeUndefined()
  })

  test('nextTick in a follow-up pass resolves before callbacks of the outer flush', async () => {
    const calls: string[] = []

    const job: SchedulerJob = () => {
      nextTick(() => calls.push('inner'))
    }
    // a post cb that queues a job makes the scheduler run another pass
    queuePostFlushCb(() => queueJob(job))

    await nextTick(() => calls.push('outer'))
    expect(calls).toEqual(['inner', 'outer'])
  })

  test('nextTick after queueing work in a follow-up pass runs after outer callbacks', async () => {
    const calls: string[] = []

    const job1: SchedulerJob = () => {
      queueJob(job2)
      nextTick(() => calls.push('inner'))
    }
    const job2: SchedulerJob = () => {
      calls.push('job2')
    }
    queuePostFlushCb(() => queueJob(job1))

    await nextTick(() => calls.push('outer'))
    expect(calls).toEqual(['job2', 'outer', 'inner'])
  })

  test('nextTick after queueing work in a follow-up pass captures errors from that pass', async () => {
    const err = new Error('follow-up error')
    let innerTick: Promise<void> | undefined

    const job1: SchedulerJob = () => {
      queuePostFlushCb(() => {
        throw err
      })
      innerTick = nextTick()
    }
    queuePostFlushCb(() => queueJob(job1))

    await expect(nextTick()).rejects.toBe(err)
    await expect(innerTick).rejects.toBe(err)
  })

  test('follow-up pass queueing work does not steal errors from a subsequent nextTick', async () => {
    const err = new Error('boom')
    let caught: unknown
    let done: Promise<void> | undefined

    queuePostFlushCb(() => {
      done = (async () => {
        queueJob(() => {
          // e.g. setting a template ref during a follow-up render pass
          queuePostFlushCb(() => {}, -1)
        })

        await Promise.resolve()

        queuePostFlushCb(() => {
          throw err
        })
        try {
          await nextTick()
        } catch (e) {
          caught = e
        }
      })()
    })

    await nextTick()
    await done
    expect(caught).toBe(err)
  })

  test('follow-up pass queueing work does not split batching of subsequent microtasks', async () => {
    const calls: number[] = []
    let value = 0
    const flushValue: SchedulerJob = () => {
      calls.push(value)
    }

    queuePostFlushCb(() => {
      queueJob(() => {
        queuePostFlushCb(() => {}, -1)
      })
      Promise.resolve().then(() => {
        value = 1
        queuePostFlushCb(flushValue)
      })
    })

    await nextTick()
    value = 2
    queuePostFlushCb(flushValue)
    await nextTick()

    expect(calls).toEqual([2])
  })

  test('nextTick tracks recovery after a nested post flush error', async () => {
    const firstError = new Error('first flush failed')
    const recoveryError = new Error('recovery flush failed')

    queuePostFlushCb(() => {
      queuePostFlushCb(() => {
        queuePostFlushCb(() => {
          throw recoveryError
        })
        throw firstError
      })
    })

    const first = nextTick()
    const recovery = Promise.resolve().then(() => nextTick())

    await Promise.all([
      expect(first).rejects.toBe(firstError),
      expect(recovery).rejects.toBe(recoveryError),
    ])
    await expect(nextTick()).resolves.toBeUndefined()
  })

  test('flushPreFlushCbs(instance) flushes only matching uid and preserves later pre jobs', async () => {
    const calls: string[] = []
    const pre1: SchedulerJob = () => calls.push('pre1')
    const pre2: SchedulerJob = () => {
      calls.push('pre2')
      // queueing a lower-id non-pre job ahead of remaining pre jobs for uid 2
      // must not terminate the loop early
      queueJob(comp1, 1)
    }
    const pre2b: SchedulerJob = () => calls.push('pre2b')
    const pre3: SchedulerJob = () => calls.push('pre3')
    const comp1: SchedulerJob = () => calls.push('comp1')
    const comp2: SchedulerJob = () => calls.push('comp2')
    const disposedPre: SchedulerJob = () => calls.push('disposed')
    disposedPre.flags = SchedulerJobFlags.DISPOSED

    queueJob(pre3, 3, true)
    queueJob(comp2, 2)
    queueJob(pre1, 1, true)
    queueJob(pre2, 2, true)
    queueJob(pre2b, 2, true)
    queueJob(disposedPre, 4, true)

    flushPreFlushCbs({ uid: 2 } as any)
    expect(calls).toEqual(['pre2', 'pre2b'])

    await nextTick()
    expect(calls).toEqual(['pre2', 'pre2b', 'pre1', 'comp1', 'comp2', 'pre3'])

    // subsequent pre job after queue drains (including disposed pre job) still flushes
    const pre5: SchedulerJob = () => calls.push('pre5')
    queueJob(pre5, 5, true)
    flushPreFlushCbs({ uid: 5 } as any)
    expect(calls).toEqual([
      'pre2',
      'pre2b',
      'pre1',
      'comp1',
      'comp2',
      'pre3',
      'pre5',
    ])
    await nextTick()
  })
})
