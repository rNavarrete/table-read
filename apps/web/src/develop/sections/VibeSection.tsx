import type { ComponentType } from 'react'
import { PageHeader, Tabs, useTab } from '../ui'
import { MoodboardTab } from './vibe/MoodboardTab'
import { PaletteTab } from './vibe/PaletteTab'
import { ReferencesTab } from './vibe/ReferencesTab'
import { SoundTab } from './vibe/SoundTab'
import { ToneTab } from './vibe/ToneTab'
import { VideosTab } from './vibe/VideosTab'

const TABS = [
  'Moodboard',
  'References',
  'Videos',
  'Palette',
  'Sound',
  'Tone',
] as const

const PANELS: Record<(typeof TABS)[number], ComponentType> = {
  Moodboard: MoodboardTab,
  References: ReferencesTab,
  Videos: VideosTab,
  Palette: PaletteTab,
  Sound: SoundTab,
  Tone: ToneTab,
}

/** Vibe page (T13.2): how the show feels. Images, references, videos,
 * color, sound and tone, one tab each. */
export function VibeSection() {
  const [tab, setTab] = useTab(TABS)
  const Panel = PANELS[tab as (typeof TABS)[number]]
  return (
    <>
      <PageHeader
        number="04"
        name="Vibe"
        title="How it feels."
        lede="Images, references, color and sound. Your partner reads these to match your tone."
      />
      <Tabs tabs={TABS} current={tab} onSelect={setTab} />
      <div role="tabpanel" aria-label={tab}>
        <Panel />
      </div>
    </>
  )
}
