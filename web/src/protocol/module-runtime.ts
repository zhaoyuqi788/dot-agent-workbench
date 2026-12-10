import * as React from 'react';
import * as ReactDOM from 'react-dom';
import * as JSX from 'react/jsx-runtime';
import * as Account from './accountSession';
import * as Appearance from '../companion/petAppearance';
export const browserModuleRuntime = { React, ReactDOM, JSX, Account, Appearance };
Object.defineProperty(globalThis, Symbol.for('masteragent.ui.v1'), {
  value: browserModuleRuntime,
  configurable: true,
});
