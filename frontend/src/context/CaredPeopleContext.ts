import { createContext } from 'react';

import type { UseCaredPeopleResult } from '../hooks/useCaredPeople';

/**
 * Invitations to be a caregiver and the people cared for (HU21), shared by every
 * private route so the notices in the top bar, the agenda and «Personas que cuido»
 * read one request. Outside the provider `useCaredPeople` fetches on its own.
 */
export const CaredPeopleContext = createContext<UseCaredPeopleResult | null>(null);
