import { layout } from './layout.js';
import { reroute } from './routing.js';
self.onmessage = ({ data }) => {
  try {
    self.postMessage({
      graph: data.options.route
        ? reroute(data.graph, data.options.ids)
        : layout(data.graph, data.options),
    });
  } catch (e) {
    self.postMessage({ error: e.message });
  }
};
