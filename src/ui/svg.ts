import { createElement } from 'react';

/** One icon. The build (scripts/build.mjs) turns every imported react-icons icon into one of these: a single element holding ready-made shapes, instead of several components for each one on the screen. */
export const icon = (shapes: string) => {
  const dangerouslySetInnerHTML = { __html: shapes }; // written by the build, never by a person
  return (props: Record<string, unknown>) => createElement('svg', { viewBox: '0 0 512 512', width: '1em', height: '1em', fill: 'currentColor', stroke: 'currentColor', strokeWidth: 0, ...props, dangerouslySetInnerHTML });
};
