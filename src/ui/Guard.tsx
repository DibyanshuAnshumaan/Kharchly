import { Component, type ReactNode } from 'react';

/** Something made ready out of sight must never take the page down with it. If it can't be drawn, it's left out until the person asks for it. */
export class Guard extends Component<{ hidden: boolean; children?: ReactNode }, { error: unknown }> {
  override state: { error: unknown } = { error: null };
  static getDerivedStateFromError(error: unknown) { return { error }; }
  override render(): ReactNode {
    if (this.state.error === null) return this.props.children;
    if (this.props.hidden) return null;
    throw this.state.error;
  }
}
