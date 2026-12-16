"use client";

import Plotly from "plotly.js-dist-min";
import factory from "react-plotly.js/factory";

const createPlotlyComponent =
  typeof factory === "function" ? factory : factory.default;
const QcPlot = createPlotlyComponent(Plotly);

export default QcPlot;
