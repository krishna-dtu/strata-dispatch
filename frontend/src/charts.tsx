import { useEffect, useRef } from "react";
import { useApp } from "./common";
declare const Chart: new (c: HTMLCanvasElement, config: object) => { destroy: () => void };
export const series: Record<string, string> = {
  metal: "#ab81c9",
  plastic: "#5287c8",
  mixed: "#139471",
  food: "#e0a14a",
};
type Props = {
  name: string;
  labels: string[];
  data: number[];
  second?: number[];
  type?: "line" | "bar" | "doughnut";
};
export function Plot({ name, data, labels, second, type = "line" }: Props) {
  const { dark } = useApp(),
    ref = useRef<HTMLCanvasElement>(null);
  const key = JSON.stringify({ data, labels, second });
  useEffect(() => {
    const css = getComputedStyle(document.body),
      fg = css.getPropertyValue("--muted"),
      grid = css.getPropertyValue("--line"),
      green = css.getPropertyValue("--accent");
    const donut = type === "doughnut",
      line = type === "line";
    const datasets = [
      {
        label: line ? "Fill" : "Volume",
        data,
        backgroundColor: donut ? labels.map((l) => series[l.toLowerCase()]) : line ? "#10a17318" : green,
        borderWidth: line ? 2 : 0,
        borderColor: green,
        pointBackgroundColor: green,
        pointRadius: 2.5,
        tension: 0.22,
        fill: line,
        borderRadius: donut ? 0 : 3,
        spacing: donut ? 3 : 0,
        maxBarThickness: 26,
      },
      ...(second
        ? [
            {
              label: "Recoverable",
              data: second,
              backgroundColor: "#83c8ad",
              borderRadius: 3,
              maxBarThickness: 26,
            },
          ]
        : []),
    ];
    const plot = new Chart(ref.current!, {
      type,
      data: { labels, datasets },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
        cutout: donut ? "72%" : undefined,
        interaction: { mode: donut ? "nearest" : "index", intersect: donut },
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              label: (item: { raw: number; dataset: { label: string } }) =>
                item.dataset.label + " " + item.raw + (line ? "%" : " L"),
            },
          },
        },
        scales: donut
          ? {}
          : {
              y: {
                beginAtZero: true,
                suggestedMax: line ? 100 : undefined,
                border: { display: false },
                grid: { color: grid },
                ticks: { color: fg, maxTicksLimit: 6, callback: (v: number) => v + (line ? "%" : "") },
              },
              x: {
                border: { display: false },
                grid: { display: false },
                ticks: { color: fg, maxTicksLimit: 7, maxRotation: 0 },
              },
            },
      },
    });
    return () => plot.destroy();
  }, [key, dark, type]);
  return (
    <div className={"plot " + type}>
      <canvas ref={ref} aria-label={name} role="img" />
    </div>
  );
}
