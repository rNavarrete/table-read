import type { ReactNode } from 'react'
import { RecipeHost } from './onboarding/RecipeOverlay'
import { LedgerScreen } from './ledger/LedgerScreen'
import { PlanScreen } from './plan/PlanScreen'
import { DashboardScreen } from './projects/DashboardScreen'
import {
  IdeaWizardRoute,
  ImportWizardRoute,
} from './projects/wizard/NewProjectWizards'
import { DevelopScreen } from './develop/DevelopScreen'
import { ReviewScreen } from './review/ReviewScreen'
import { WriteScreen } from './write/WriteScreen'
import { ConfirmSignInScreen } from './account/ConfirmSignInScreen'
import { SignInScreen } from './account/SignInScreen'
import { SettingsScreen } from './account/SettingsScreen'

// No router (T0.1 scaffold; see main.tsx's /tokens switch for the same
// precedent) — each mode adds its own pathname branch. ModeSwitcher's
// navigation and AppShell's ⌘1-4 shortcut both navigate by setting
// `window.location.pathname`, so this is the one place that reads it back.
function App() {
  const path = window.location.pathname
  // T12.1: the sign-in pages stand alone (no recipes, no shell).
  const signInPath = path.replace(/(.)\/$/, '$1')
  if (signInPath === '/signin') return <SignInScreen />
  if (signInPath === '/signin/confirm') return <ConfirmSignInScreen />
  if (signInPath === '/account' || signInPath === '/settings')
    return <SettingsScreen />
  let screen: ReactNode
  if (path === '/') {
    if (new URLSearchParams(window.location.search).has('project')) {
      screen = <WriteScreen />
    } else {
      window.location.replace('/projects')
      return null
    }
  } else if (path === '/projects') screen = <DashboardScreen />
  else if (path === '/projects/new/idea') screen = <IdeaWizardRoute />
  else if (path === '/projects/new/import') screen = <ImportWizardRoute />
  else if (path === '/develop') screen = <DevelopScreen />
  else if (path === '/plan') screen = <PlanScreen />
  else if (path === '/review') screen = <ReviewScreen />
  else if (path === '/ledger') screen = <LedgerScreen />
  else screen = <WriteScreen />

  return (
    <>
      {screen}
      <RecipeHost />
    </>
  )
}

export default App
