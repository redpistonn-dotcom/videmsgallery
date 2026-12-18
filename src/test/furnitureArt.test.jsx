import React from 'react'
import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import FurnitureArt from '../components/FurnitureArt'

describe('FurnitureArt', () => {
  it('renders with fallback shape and colour when optional values are null', () => {
    const markup = renderToStaticMarkup(<FurnitureArt kind={null} tone={null} />)

    expect(markup).toContain('x="105" y="92"')
    expect(markup).toContain('fill="#7B1E2E"')
  })
})
