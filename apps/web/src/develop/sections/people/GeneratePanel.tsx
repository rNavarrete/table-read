import { useState } from 'react'
import { PrimaryButton } from '../../ui'
import { Segmented } from './Portrait'

const MODELS = ['Nano Banana', 'GPT Image'] as const
const STYLES = ['Film still', 'Photo', 'Illustrated', 'Sketch'] as const

/** "Generate with AI" for a character sheet: an editable prompt drafted from
 * the profile, a model and a style. Nothing is generated yet. */
export function GeneratePanel({ draft }: { draft: string }) {
  const [prompt, setPrompt] = useState(draft)
  const [model, setModel] = useState<(typeof MODELS)[number]>(MODELS[0])
  const [style, setStyle] = useState<(typeof STYLES)[number]>(STYLES[0])
  return (
    <section
      aria-label="Generate with AI"
      className="mt-5 rounded-card border border-tr-border p-4"
    >
      <div className="flex flex-wrap items-baseline gap-2.5">
        <h3 className="text-13 font-semibold text-tr-text-primary">
          ✦ Generate with AI
        </h3>
        <span className="text-12 text-tr-text-secondary">
          Built from what you’ve written. Private reference only, always marked
          as AI.
        </span>
      </div>
      <textarea
        value={prompt}
        onChange={(e) => setPrompt(e.target.value)}
        aria-label="Image prompt"
        rows={3}
        className="mt-2.5 block w-full resize-y rounded-control bg-tr-surface-sunken px-3 py-2.5 text-13 text-tr-text-primary focus:outline-none"
      />
      <div className="mt-2.5 flex flex-wrap items-center gap-2.5">
        <Segmented
          label="Model"
          options={MODELS}
          value={model}
          onChange={setModel}
        />
        <Segmented
          label="Style"
          options={STYLES}
          value={style}
          onChange={setStyle}
        />
        <span className="flex-1" />
        {/* DESIGN-GAP(T13.6): image generation and uploads */}
        <PrimaryButton disabled title="Image generation is not available yet">
          Generate
        </PrimaryButton>
      </div>
      <p className="mt-2 text-12 text-tr-text-muted">
        Image generation is coming soon. For now, add an image by link.
      </p>
    </section>
  )
}
