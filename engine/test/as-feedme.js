// Imported by a test file whose tests call the brand's code directly (not through a request): they run as FeedMe,
// brand 1, the brand every row made before brands belongs to. A test about another brand wraps its work in withBrand.
// It works because node:test keeps the context a test was declared in, and this import runs before any test() call.
import { enterBrand } from '../lib/brand-context.js';
import { FEEDME_BRAND_ID } from '../lib/brand.js';

enterBrand({ id: FEEDME_BRAND_ID, slug: 'feedme', name: 'FeedMe' });
