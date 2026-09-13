import os
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
ENV_FILE = ROOT / ".env"
SCRAPER_SCRIPT = ROOT / "scripts" / "fetchProblems.js"

CATEGORIES = [
    "graphs", "trees", "dp", "math", "strings",
    "data_structures", "sortare", "backtracking", "binary_search",
]
DIFFICULTIES = ["easy", "medium", "hard"]
SOURCES = ["edu", "arhiva"]


def load_env_file(path):
    values = {}
    if not path.exists():
        return values
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, _, value = line.partition("=")
        key = key.strip()
        value = value.strip().strip('"').strip("'")
        if key:
            values[key] = value
    return values


def prompt(label, default=""):
    suffix = f" [{default}]" if default else ""
    value = input(f"{label}{suffix}: ").strip()
    return value or default


def prompt_choice(label, choices, default=""):
    while True:
        value = prompt(f"{label} ({'/'.join(choices)})", default)
        if not value or value in choices:
            return value
        print(f"  Valoare invalida. Alege una din: {', '.join(choices)} (sau Enter ca sa sari peste).")


def prompt_count(label, default=""):
    while True:
        value = prompt(label, default)
        if not value or (value.isdigit() and int(value) > 0):
            return value
        print("  Scrie un numar intreg pozitiv (sau Enter).")


def ask_yes(label):
    return prompt(f"{label} (y/N)", "n").lower().startswith("y")


def ask_edu_args():
    print(f"Categorii valide: {', '.join(CATEGORIES)}")
    category = prompt_choice("Categorie", CATEGORIES)
    difficulty = prompt_choice("Dificultate", DIFFICULTIES)
    print(
        "Slug = identificatorul scurt al problemei din URL-ul infoarena.ro\n"
        "  (ex: infoarena.ro/problema/bfs -> slug-ul e \"bfs\"). Lasa gol ca sa\n"
        "  importi mai multe probleme deodata, dupa categorie/dificultate."
    )
    slug = prompt("Slug problema")
    count = prompt_count("Cate probleme sa ia (Enter = fara limita)")

    args = []
    if category:
        args.append(f"--category={category}")
    if difficulty:
        args.append(f"--difficulty={difficulty}")
    if slug:
        args.append(f"--slug={slug}")
    if count:
        args.append(f"--limit={count}")
    if ask_yes("Force reimport probleme existente?"):
        args.append("--force")
    return args


def ask_archive_args():
    print(
        "Slug = identificatorul din URL (ex: infoarena.ro/problema/flip -> \"flip\").\n"
        "  Lasa gol ca sa iei urmatoarele probleme neimportate din arhiva."
    )
    slug = prompt("Slug problema")

    args = []
    if slug:
        args.append(f"--slug={slug}")
    else:
        args.append(f"--limit={prompt_count('Cate probleme sa ia', '10')}")
        if ask_yes("Reincerci si problemele sarite la rularile anterioare?"):
            args.append("--retry-skipped")
    if ask_yes("Force reimport probleme existente?"):
        args.append("--force")
    return args


def main():
    env_values = load_env_file(ENV_FILE)
    gemini_key = env_values.get("GEMINI_API_KEY") or os.environ.get("GEMINI_API_KEY")
    if not gemini_key:
        print(f"Nu am gasit GEMINI_API_KEY.")
        print(f"Adauga-l in {ENV_FILE} astfel:\n  GEMINI_API_KEY=cheia_ta")
        sys.exit(1)

    if not SCRAPER_SCRIPT.exists():
        print(f"Nu gasesc scriptul {SCRAPER_SCRIPT}")
        sys.exit(1)

    print("Configureaza rularea scraperului (Enter ca sa sari peste un parametru).")
    print(
        "Surse:\n"
        "  edu    - arhiva educationala infoarena (~63 probleme, teste oficiale)\n"
        "  arhiva - toata arhiva infoarena (~2350 probleme). Gemini alege categoria, iar\n"
        "           solutia e verificata pe exemplele din enunt + o solutie brute force.\n"
        "           Consuma 1-4 cereri Gemini per problema (cota gratuita: ~500/zi)."
    )
    source = prompt_choice("Sursa", SOURCES, "edu")
    extra = ask_archive_args() if source == "arhiva" else ask_edu_args()
    args = ["node", str(SCRAPER_SCRIPT), f"--source={source}", *extra]

    run_env = os.environ.copy()
    run_env["GEMINI_API_KEY"] = gemini_key
    for extra_key in ("GEMINI_MODEL", "JUDGE0_HOST", "JUDGE0_KEY"):
        if extra_key in env_values:
            run_env[extra_key] = env_values[extra_key]

    print(f"\nRulez: {' '.join(args)}\n")
    result = subprocess.run(args, cwd=ROOT, env=run_env)
    sys.exit(result.returncode)


if __name__ == "__main__":
    main()
