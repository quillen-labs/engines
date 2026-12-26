# Quillen Labs engines

Build a writing field, a drawing surface or a branching story. Use each engine independently. The examples keep edits in memory and leave storage to your application.

| Engine | Start here | Example | Best fit |
|---|---|---|---|
| QuillenDraw | [Canvas API](docs/draw.md) | [Draw](examples/draw.ts) | Sketches, diagrams and signatures |
| QuillenText | [Document API](docs/text.md) | [Write](examples/text.ts) | Notes, writing tools and rich documents |
| QuillenFlow | [Graph API](docs/flow.md) | [Connect](examples/flow.tsx) | Editable diagrams and playable narratives |

## Install one editor

| Package | Install | Try it |
| --- | --- | --- |
| [QuillenDraw](https://www.npmjs.com/package/@quillen-labs/draw) | `npm i @quillen-labs/draw` | [Draw on a canvas](https://quillenlabs.com/play/quillendraw/) |
| [QuillenText](https://www.npmjs.com/package/@quillen-labs/text) | `npm i @quillen-labs/text` | [Edit a document](https://quillenlabs.com/play/quillentext/) |
| [QuillenFlow](https://www.npmjs.com/package/@quillen-labs/flow) | `npm i @quillen-labs/flow` | [Build a branching story](https://quillenlabs.com/play/quillenflow/) |

Use a modern browser and a bundler that handles CSS. Flow’s visual editor requires React 19. Text also works without React. See each package README for a complete example.

To request the current stable release in an existing project, append `@latest`, for example `npm i @quillen-labs/draw@latest`. Review the changelog for breaking changes first. Test your app and commit the updated lockfile.

## Build and test

Use Node 22.24.0 with npm 11.15.0. Run these commands from the root of a clean checkout.

```sh
npm ci --ignore-scripts
npx playwright install chromium firefox webkit
npm run build
npm test
```

The build produces npm archives and a SHA-256 manifest under dist. Tests install those exact archives into a temporary project, compare the declared and runtime exports, type-check each documented example and mount it in three browsers. The package manager needs network access or a populated cache. Browser examples run offline on a simulated secure origin.

See [Engine releases](docs/releases.md) for the version policy. The package guides explain stylesheet imports and peer requirements. [Contributions](CONTRIBUTING.md) and [security reports](SECURITY.md) are welcome.

## License

The original engines and examples are [MIT licensed](LICENSE). Keep applicable third-party notices when distributing builds. Attribution in your user interface is optional. [Quillen Labs](https://quillenlabs.com/)
