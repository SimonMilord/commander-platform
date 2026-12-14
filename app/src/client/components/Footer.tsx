/** Required notices: Wizards Fan Content Policy and Scryfall credit (E0-4). */
export function Footer() {
  return (
    <footer className="border-t border-ink-800 px-6 py-5 text-xs leading-relaxed text-ink-400">
      <p>
        Commander Platform is unofficial Fan Content permitted under the{" "}
        <a className="underline hover:text-ink-200" href="https://company.wizards.com/en/legal/fancontentpolicy" target="_blank" rel="noreferrer">
          Fan Content Policy
        </a>
        . Not approved/endorsed by Wizards. Portions of the materials used are property of Wizards of the Coast. ©Wizards of the Coast LLC.
      </p>
      <p className="mt-1">
        Card data and images courtesy of{" "}
        <a className="underline hover:text-ink-200" href="https://scryfall.com" target="_blank" rel="noreferrer">
          Scryfall
        </a>
        . Not affiliated with or endorsed by Scryfall.
      </p>
    </footer>
  );
}
