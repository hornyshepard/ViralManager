// The signed-in routes that serve a brand's file, as test/brand-file-routes.test.js tests them (PR3 brand files plan,
// Tasks 2-5). Isolation test 5 (test/brand-isolation.test.js) asks each one for FeedMe's file as Test Brand.
// A list of its own, not an export of the test file: importing a test file runs its tests in the importing file too.
// :id is the id of the row that names the file; :name a file name in the brand's folder of `kind`.
// The public routes (/d/<slug>/image, /p/<token>/concepts/<id>/media) find their brand from the row; see test 7.
export const FILE_ROUTES = [
  { path: '/productions/:id/file/0' },
  { path: '/productions/:id/song' },
  { path: '/productions/:id/source' },
  { path: '/productions/:id/pictures/1' },
  { path: '/productions/:id/static/picture/main' },
  { path: '/productions/:id/carousel/picture/0' },
  { path: '/characters/swaps/:id/file/result' },
  { path: '/footage/:id/file' },
  { path: '/footage/:id/poster' },
  { path: '/radar/:id/media/:name', kind: 'radar' },
  { path: '/radar/:id/material/:name', kind: 'uploads' },
  { path: '/batches/files/:name', kind: 'uploads' },
  { path: '/files/:name', kind: 'uploads' },
  { path: '/brand/files/:name', kind: 'look' },
];
