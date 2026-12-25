"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";

type Release = {
  version: string;
  date: string;
  items: string[];
  sections?: Array<{
    title: string;
    items: string[];
  }>;
};

const releases: Release[] = [
  {
    version: "1.0.0",
    date: "12/22/26",
    items: [
      "Published the website for the first time",
      "Added Typing Test and Spelling Bee mode",
    ],
  },
  {
    version: "1.1.0",
    date: "12/22/26",
    items: [
      "Added WPM history",
      "Added global chat",
      "Improved final test results in Typing Test mode",
    ],
  },
  {
    version: "1.2.0",
    date: "12/22/26",
    items: [
      "Added global leaderboards (didn't work)",
      "Added WRs",
      "Added profiles",
      "Added auto ban (didn't work)",
      "Updated chat",
      "Added dictionary (didn't work)",
    ],
  },
  {
    version: "1.2.1",
    date: "12/22/26",
    items: [
      "Fixed global leaderboards",
      "Fixed auto ban",
      "Added more features to owner panel",
      "Added practice mode to Dictionary",
    ],
  },
  {
    version: "1.3.0",
    date: "12/23/26",
    items: [
      "Fixed WPM graph in typing test results",
      "Changed the layout of settings",
      "Added new settings",
      "Added 38 new words",
      "Added coin reward system and shop (shop has no items at this moment)",
    ],
  },
  {
    version: "2.0.0",
    date: "12/24/26",
    items: [
      "Removed fonts from Settings",
      "Added Inventory button",
      'Fixed hiding categories with the " v " button (Shop, Inventory and Settings)',
      "Added coin rewards in Spelling Bee mode",
      "Changed the website's icon",
      "First test typed / first word spelled daily gives bonus +500 coins",
    ],
    sections: [
      {
        title: "Unique website customization!",
        items: [
          "Added Color & Font crates to the shop (gambling for visual changes basically)",
          "Added Visual Upgrades to the shop (gradients and more)",
        ],
      },
    ],
  },
  {
    version: "2.1.0",
    date: "12/24/26",
    items: [
      "Changed the website's name (Typing Test -> Demon's SB)",
      "Added a background music player with customizable audio volume and other small features",
    ],
  },
  {
    version: "2.2.1",
    date: "12/25/26",
    items: [
      "Hid WRs of banned players",
      "Fixed the issue where selected options weren't highlighted",
      "Added Update Log",
      "Added Discord Join button",
      "Added more features to the admin panel",
    ],
  },
  {
    version: "2.3.1",
    date: "12/25/26",
    items: ["Added mobile support"],
  },
];

export function UpdateLog() {
  const [expanded, setExpanded] = useState<Record<string, boolean>>(
    () => Object.fromEntries(releases.map(({ version }) => [version, true])),
  );

  return (
    <div className="mt-8 space-y-5">
      {releases.slice().reverse().map((release) => {
        const isExpanded = expanded[release.version];
        const contentId = `update-log-${release.version.replace(/\./g, "-")}`;

        return (
          <section
            key={release.version}
            className="border border-line bg-surface p-3 sm:p-7"
          >
            <h2>
              <button
                type="button"
                aria-expanded={isExpanded}
                aria-controls={contentId}
                onClick={() =>
                  setExpanded((current) => ({
                    ...current,
                    [release.version]: !current[release.version],
                  }))
                }
                className="flex w-full items-center gap-2 text-left sm:gap-3"
              >
                <ChevronDown
                  aria-hidden="true"
                  className={`size-4 shrink-0 text-muted transition-transform duration-300 sm:size-5 ${
                    isExpanded ? "" : "-rotate-90"
                  }`}
                />
                <span className="text-base font-semibold text-white sm:text-xl">
                  Update {release.version}
                </span>
                <span className="font-mono text-[10px] text-muted sm:text-xs">
                  - {release.date}
                </span>
              </button>
            </h2>
            <div
              id={contentId}
              aria-hidden={!isExpanded}
              inert={!isExpanded}
              className={`settings-category-content ${
                isExpanded ? "" : "settings-category-content-collapsed"
              }`}
            >
              <div className="min-h-0 overflow-hidden">
                <div className="mt-5 border-t border-line pt-4">
                  <ul className="list-disc space-y-1.5 pl-4 text-xs leading-5 text-muted sm:space-y-2 sm:pl-5 sm:text-sm sm:leading-6">
                    {release.items.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                  {release.sections?.map((section) => (
                    <div key={section.title} className="mt-5">
                      <h3 className="font-mono text-xs uppercase tracking-[0.14em] text-accent">
                        {section.title}
                      </h3>
                      <ul className="mt-3 list-disc space-y-1.5 pl-4 text-xs leading-5 text-muted sm:space-y-2 sm:pl-5 sm:text-sm sm:leading-6">
                        {section.items.map((item) => (
                          <li key={item}>{item}</li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </section>
        );
      })}
    </div>
  );
}
