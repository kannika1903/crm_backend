// @ts-nocheck
import { leadMetadata as validateLeadMetadata } from './leads.validation.js';
import { fail } from '../../shared/validation.js';
export function leadMetadata(body, previous = {}) {
    try {
        return validateLeadMetadata(body, previous);
    }
    catch (error) {
        fail(400, error instanceof Error ? error.message : 'Invalid lead details.');
    }
    throw new Error('Invalid lead details.');
}
