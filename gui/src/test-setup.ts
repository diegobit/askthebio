import "@testing-library/jest-dom/vitest";

// jsdom has no WebGL and logs an error when asked. Answer like a browser without it.
HTMLCanvasElement.prototype.getContext = () => null;
