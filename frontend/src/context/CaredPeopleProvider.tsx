import type { ReactNode } from 'react';

import { useCaredPeopleState } from '../hooks/useCaredPeople';
import { CaredPeopleContext } from './CaredPeopleContext';

/** One request for the whole private area; it is read again when the person comes back to the tab. */
export function CaredPeopleProvider({ children }: { children: ReactNode }) {
  const value = useCaredPeopleState();
  return <CaredPeopleContext.Provider value={value}>{children}</CaredPeopleContext.Provider>;
}
