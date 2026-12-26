import { Component, type ReactNode, type ComponentType } from 'react'
import { activate, plugins } from '../shared/plugins.ts'
import { visualDescription, type Widget } from '../shared/intelligence.ts'
import views from '../plugins/generated/presentation.ts'
import './visual.css'

// Presentation code is bundled only in the clients. Both clients use the same
// bindings; no plugin code is selected from a URL or imported from a reply.
const registry = activate<{ visual: ComponentType<{ spec: never }> }>(plugins, views, ['visual'])
class Boundary extends Component<{ children: ReactNode; fallback: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children
  }
}

export function Interactive({ spec, enabled }: { spec: Widget; enabled: boolean }) {
  const fallback = (
    <div className="visual-text">
      <strong>{spec.title}</strong>
      {'\n'}
      {visualDescription(spec)}
    </div>
  )
  if (!enabled) return fallback
  // The discriminator is already checked by the owning visual.ts schema.
  const View = registry.get('visual', spec.type) as ComponentType<{ spec: Widget }>
  return (
    <Boundary fallback={fallback}>
      <View spec={spec} />
    </Boundary>
  )
}
