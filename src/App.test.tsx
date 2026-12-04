// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import App from './App'
import { AppProvider } from './contexts'

vi.mock('./components/builders/KnowledgeGraphPlayground', () => ({
  KnowledgeGraphPlayground: ({ onOpenBuilder, buildFocus }: { onOpenBuilder: () => void; buildFocus?: { indexName: string } }) =>
    <><h2>Playground content</h2><button onClick={onOpenBuilder}>Build a graph</button>{buildFocus && <p>{buildFocus.indexName}</p>}</>,
}))
vi.mock('./components/builders/KnowledgeGraphBuilder', () => ({
  KnowledgeGraphBuilder: ({ onOpenPlayground }: { onOpenPlayground: (result: { endpoint: string; kind: 'topic'; indexName: string }) => void }) =>
    <><h2>Builder content</h2><button onClick={() => onOpenPlayground({ endpoint: 'https://test.search.windows.net', kind: 'topic', indexName: 'built-topics' })}>Open in Playground</button></>,
}))
vi.mock('./components/builders/OntologyEditor', () => ({
  OntologyEditor: () => <h2>Ontology content</h2>,
}))

afterEach(cleanup)

it('shows only the active graph tool, and restores ordinary results when returning to the results tab', async () => {
  render(<AppProvider><App /></AppProvider>)
  await screen.findByTitle('First Experiment (auto-created)')
  const banner = within(await screen.findByRole('banner'))
  const latest = screen.getByRole('button', { name: /\(latest\)/ })
  const compareButton = { name: /Compare as table|表で比較/ }
  fireEvent.click(latest)
  expect(screen.getByRole('button', compareButton)).toBeVisible()

  fireEvent.click(banner.getByRole('button', { name: 'Knowledge Graph Playground' }))
  expect(await screen.findByRole('heading', { name: 'Playground content' })).toBeVisible()
  expect(screen.queryByRole('button', compareButton)).not.toBeInTheDocument()

  fireEvent.click(banner.getByRole('button', { name: 'Ontology Editor' }))
  expect(await screen.findByRole('heading', { name: 'Ontology content' })).toBeVisible()
  expect(screen.queryByRole('heading', { name: 'Playground content' })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', compareButton)).not.toBeInTheDocument()

  fireEvent.click(latest)
  expect(screen.getByRole('button', compareButton)).toBeVisible()
})

it('opens the separate graph builder from the Playground and hands its result back', async () => {
  render(<AppProvider><App /></AppProvider>)
  await screen.findByTitle('First Experiment (auto-created)')
  const banner = within(await screen.findByRole('banner'))
  fireEvent.click(banner.getByRole('button', { name: 'Knowledge Graph Playground' }))
  fireEvent.click(await screen.findByRole('button', { name: 'Build a graph' }))
  expect(await screen.findByRole('heading', { name: 'Builder content' })).toBeVisible()
  expect(screen.queryByRole('heading', { name: 'Playground content' })).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Open in Playground' }))
  expect(await screen.findByText('built-topics')).toBeVisible()
  expect(screen.queryByRole('heading', { name: 'Builder content' })).not.toBeInTheDocument()
})
