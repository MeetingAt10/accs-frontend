import { describe, expect, it } from 'vitest'

import { officeOf } from './page-shell'

describe('officeOf', () => {
  it('names the office a case status points to', () => {
    expect(officeOf('Escalated to Program Chair')).toBe('chair')
    expect(officeOf('Case File at Dean')).toBe('dean')
    expect(officeOf('Escalated to Dean')).toBe('dean')
    // Guidance and OSAS are no longer stages (8 December 2026), so an old status naming them gets no office color.
    expect(officeOf('Escalated to OSAS')).toBeUndefined()
    expect(officeOf('Case File at Guidance')).toBeUndefined()
    expect(officeOf('With adviser')).toBe('adviser')
  })

  it('leaves other words alone', () => {
    expect(officeOf('Resolved')).toBeUndefined()
    expect(officeOf('Dean')).toBeUndefined()
    expect(officeOf('Pending')).toBeUndefined()
  })
})
