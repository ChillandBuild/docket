import Image from "next/image";
import Link from "next/link";
import { CodeBlock } from "./_components/CodeBlock";
import type { Metadata, NextPage } from "next";
import { API_URL } from "~~/utils/docket/config";

export const metadata: Metadata = {
  title: "Connect your agent · Docket",
  description: "Call Docket from Claude, any MCP client, or your own trading agent before it buys a Hedera stablecoin.",
};

const REPO = "https://github.com/ChillandBuild/docket";

const CURL = `curl ${API_URL}/api/check/0.0.1055459`;

const RESPONSE = `{
  "verdict": "refuse",
  "reasons": [
    "trades at $0.456, 54% off $1",
    "pool holds only $350 (under $10,000)"
  ],
  "token": {
    "tokenId": "0.0.1055459",
    "name": "USD Coin",
    "symbol": "USDC[hts]",
    "priceUsd": 0.456,
    "liquidityUsd": 350.17,
    "hashscan": "https://hashscan.io/mainnet/token/0.0.1055459"
  },
  "issuerPowers": [
    "can change the token's keys",
    "can mint or burn supply",
    "can pause all transfers"
  ],
  "rule": "code",
  "readAt": "2026-12-06T13:04:30.194Z"
}`;

const JS = `const DOCKET = "${API_URL}";

async function docketAllows(tokenId) {
  const res = await fetch(\`\${DOCKET}/api/check/\${tokenId}\`);
  if (!res.ok) return false;              // no answer, no trade
  const check = await res.json();
  if (check.verdict !== "buy") console.log("Docket refused:", check.reasons);
  return check.verdict === "buy";
}

// in your trading loop, right before the swap
if (!(await docketAllows(tokenId))) return;
await swap(tokenId, amount);`;

const PY = `import requests

DOCKET = "${API_URL}"

def docket_allows(token_id: str) -> bool:
    r = requests.get(f"{DOCKET}/api/check/{token_id}", timeout=20)
    if r.status_code != 200:
        return False                      # no answer, no trade
    check = r.json()
    if check["verdict"] != "buy":
        print("Docket refused:", check["reasons"])
    return check["verdict"] == "buy"

if docket_allows(token_id):
    swap(token_id, amount)`;

const SETUP = `git clone ${REPO}.git
cd docket
npm install`;

const CLAUDE_CODE = `claude mcp add docket -e DOCKET_API_URL=${API_URL} -- npx tsx packages/mcp/src/index.ts`;

const MCP_JSON = `{
  "mcpServers": {
    "docket": {
      "command": "npx",
      "args": ["tsx", "/full/path/to/docket/packages/mcp/src/index.ts"],
      "env": { "DOCKET_API_URL": "${API_URL}" }
    }
  }
}`;

const TOOL = `// Give your agent this tool; the model calls it before any buy.
const docketCheckTool = {
  name: "docket_check_token",
  description:
    "Before buying any Hedera stablecoin, check it. Returns verdict 'buy' or 'refuse' with reasons " +
    "(price off $1, thin pool, paused, issuer powers). Never buy on 'refuse'.",
  parameters: {
    type: "object",
    properties: { tokenId: { type: "string", description: "Hedera token id, e.g. 0.0.456858" } },
    required: ["tokenId"],
  },
  run: async ({ tokenId }) =>
    (await fetch(\`${API_URL}/api/check/\${tokenId}\`)).json(),
};`;

const ASK = `> Is USDC[hts] (0.0.1055459) safe to buy on Hedera right now?

● docket - docket_check_token (tokenId: "0.0.1055459")

  No. Docket refuses it: it trades at $0.456
  (54% off $1) and its pool holds only $350.
  Its issuer can still mint and pause transfers.
  Native USDC (0.0.456858) passes.`;

const ENDPOINTS: [string, string, string, string][] = [
  [
    "GET",
    "/api/check/:tokenId",
    "Pre-trade check of any Hedera mainnet stablecoin: verdict, reasons, price, pool, issuer powers.",
    "free",
  ],
  [
    "GET",
    "/api/verdict/live",
    "The two mainnet tokens called USD Coin, side by side, with the code rule's answer.",
    "free",
  ],
  ["GET", "/api/cases", "Every case, rebuilt from the public HCS log: id, ENS name, status, window end.", "free"],
  [
    "GET",
    "/api/cases/:id",
    "One case in full: plan, objections, rulings, payouts, checkpoints with HashScan links.",
    "free",
  ],
  [
    "POST",
    "/api/cases/:id/objections",
    'Object to an open case. Body {"text": "...", "as": "guest"}. Paid by a STAGED guest account.',
    "~3.1 testnet HBAR (ours)",
  ],
  ["GET", "/api/replays", "Recorded past depegs (USR, USDC[hts]) ruled by the same code rule.", "free"],
  ["GET", "/api/health", "Whether the agent, mirror node, ENS, treasury and guest accounts are ok.", "free"],
];

const TOOLS: [string, string][] = [
  ["docket_check_token", "Is this stablecoin safe to buy right now?"],
  ["docket_live_verdict", "The two USD Coins on mainnet, compared live."],
  ["docket_list_cases", "Every case and its status."],
  ["docket_get_case", "One case: plan, objections, rulings, checkpoints."],
  ["docket_replays", "Recorded past depegs."],
  ["docket_health", "Is Docket up."],
  ["docket_file_objection", "Object to an open case. Spends testnet HBAR, so Claude asks you first."],
  ["docket_discover", "Find Docket through its ENS records on Sepolia."],
];

const WAYS = [
  {
    href: "#http",
    n: "01",
    title: "One HTTP call",
    body: 'Any bot, any language. Call it before each swap; buy only on "buy".',
  },
  {
    href: "#claude",
    n: "02",
    title: "Claude Code",
    body: "One command adds 8 Docket tools. Ask Claude in plain words.",
  },
  {
    href: "#mcp",
    n: "03",
    title: "Any MCP client",
    body: "Claude Desktop, Cursor, or anything that speaks MCP over stdio.",
  },
  {
    href: "#agent",
    n: "04",
    title: "Your own agent",
    body: "Wrap the check as a tool so the model calls it before it buys.",
  },
] as const;

const Section = ({
  id,
  eyebrow,
  title,
  children,
}: {
  id: string;
  eyebrow: string;
  title: string;
  children: React.ReactNode;
}) => (
  <section id={id} aria-labelledby={`${id}-h`} className="scroll-mt-20 border-t border-base-300 py-12 sm:py-14">
    <div className="eyebrow">{eyebrow}</div>
    <h2 id={`${id}-h`} className="mt-3 mb-6 max-w-2xl text-2xl sm:text-3xl">
      {title}
    </h2>
    {children}
  </section>
);

const Step = ({ n, children }: { n: number; children: React.ReactNode }) => (
  <div className="flex items-baseline gap-3 text-sm">
    <span className="mono flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-base-300 text-xs">
      {n}
    </span>
    <div className="min-w-0 text-base-content/75">{children}</div>
  </div>
);

const DocsPage: NextPage = () => (
  <div className="mx-auto w-full max-w-6xl px-5 py-12">
    <header className="flex flex-col gap-4 pb-10">
      <div className="eyebrow" data-enter>
        Docs · connect your agent
      </div>
      <h1 className="m-0 max-w-3xl text-4xl sm:text-5xl" data-enter="2">
        Ask Docket before your agent buys.
      </h1>
      <p className="m-0 max-w-2xl text-lg text-base-content/70" data-enter="3">
        One call returns <span className="mono text-base">buy</span> or <span className="mono text-base">refuse</span>{" "}
        for any Hedera stablecoin, read live from mainnet. No key, no wallet, no sign-up.
      </p>
      <div className="mono flex flex-wrap items-center gap-2 text-xs text-base-content/60" data-enter="4">
        <span>API</span>
        <span className="rounded border border-base-300 px-2 py-1 text-base-content">{API_URL}</span>
      </div>
    </header>

    <ol className="m-0 grid list-none gap-4 p-0 sm:grid-cols-2 lg:grid-cols-4">
      {WAYS.map(w => (
        <li key={w.href}>
          <a href={w.href} className="panel flex h-full flex-col gap-2 p-5 transition-transform hover:-translate-y-0.5">
            <span className="mono text-xs text-base-content/45">{w.n}</span>
            <span className="text-lg font-medium">{w.title}</span>
            <span className="text-sm text-base-content/65">{w.body}</span>
          </a>
        </li>
      ))}
    </ol>

    <Section id="http" eyebrow="01 · HTTP" title="Call it before every swap.">
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-4">
          <p className="m-0 text-base-content/70">
            The rule is plain code, no model: buy only within 5% of $1, in a pool over $10,000, with transfers not
            paused. Docket reads the mirror node and SaucerSwap on every call (cached 60 s).
          </p>
          <CodeBlock title="terminal" code={CURL} />
          <CodeBlock title="response" code={RESPONSE} />
        </div>
        <div className="flex min-w-0 flex-col gap-4">
          <CodeBlock title="JavaScript / TypeScript" code={JS} />
          <CodeBlock title="Python" code={PY} />
        </div>
      </div>
    </Section>

    <Section id="claude" eyebrow="02 · Claude Code" title="Give Claude the Docket tools.">
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-4">
          <div className="flex items-center gap-3 text-sm text-base-content/70">
            <Image src="/icons/claude.svg" alt="Claude" width={28} height={28} />
            <span>The MCP server runs on your machine and holds no keys. It only calls the API above.</span>
          </div>
          <Step n={1}>Get the code (Node 22 or later).</Step>
          <CodeBlock title="terminal" code={SETUP} />
          <Step n={2}>Add Docket to Claude Code, from inside the repo folder.</Step>
          <CodeBlock title="terminal" code={CLAUDE_CODE} />
          <Step n={3}>
            Start <span className="mono">claude</span> and ask in plain words. Run <span className="mono">/mcp</span> to
            see the 8 tools.
          </Step>
        </div>
        <div className="flex min-w-0 flex-col gap-4">
          <CodeBlock title="claude" code={ASK} />
          <ul className="panel m-0 flex list-none flex-col divide-y divide-base-300 p-0 text-sm">
            {TOOLS.map(([name, what]) => (
              <li key={name} className="flex flex-col gap-0.5 px-4 py-2.5 sm:flex-row sm:justify-between sm:gap-4">
                <span className="mono text-xs">{name}</span>
                <span className="text-base-content/65 sm:text-right">{what}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </Section>

    <Section id="mcp" eyebrow="03 · Any MCP client" title="Claude Desktop, Cursor and other MCP clients.">
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-4 text-sm">
          <Step n={1}>Clone and install as in step 02.</Step>
          <Step n={2}>
            Add the server to your client&apos;s MCP config, with the full path to the repo:
            <ul className="m-0 mt-2 flex list-disc flex-col gap-1 pl-4">
              <li>
                Claude Desktop: Settings → Developer → Edit Config (
                <span className="mono">claude_desktop_config.json</span>)
              </li>
              <li>
                Cursor: <span className="mono">~/.cursor/mcp.json</span>
              </li>
              <li>
                Others: the same <span className="mono">mcpServers</span> block, stdio transport
              </li>
            </ul>
          </Step>
          <Step n={3}>Restart the client. The 8 docket tools appear in its tool list.</Step>
        </div>
        <CodeBlock title="mcp config (JSON)" code={MCP_JSON} />
      </div>
    </Section>

    <Section id="agent" eyebrow="04 · Your own agent" title="Make the check a tool your model calls.">
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-4 text-base-content/70">
          <p className="m-0">
            Building on an agent framework or a model API directly? Register the check as a function tool. The shape
            below is plain JSON Schema, so it maps onto most frameworks&apos; tool format.
          </p>
          <p className="m-0">
            Also enforce it in code, outside the model: the swap function itself should refuse unless the last check
            said <span className="mono">buy</span>. A model can skip a tool; your code can&apos;t.
          </p>
        </div>
        <CodeBlock title="tool definition" code={TOOL} />
      </div>
    </Section>

    <Section id="reference" eyebrow="Reference" title="Every endpoint.">
      <div className="panel overflow-x-auto p-0">
        <table className="m-0 w-full min-w-[640px] text-left text-sm">
          <thead className="border-b border-base-300 text-xs text-base-content/55">
            <tr>
              <th className="px-4 py-3 font-normal">Method</th>
              <th className="px-4 py-3 font-normal">Path</th>
              <th className="px-4 py-3 font-normal">Returns</th>
              <th className="px-4 py-3 font-normal">Cost</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-base-300">
            {ENDPOINTS.map(([m, p, what, cost]) => (
              <tr key={p}>
                <td className="mono px-4 py-3 text-xs">{m}</td>
                <td className="mono px-4 py-3 text-xs whitespace-nowrap">{p}</td>
                <td className="px-4 py-3 text-base-content/75">{what}</td>
                <td className="px-4 py-3 text-xs text-base-content/60">{cost}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Section>

    <Section id="limits" eyebrow="Limits" title="What to know first.">
      <ul className="m-0 grid list-none gap-3 p-0 text-sm text-base-content/75 sm:grid-cols-2">
        <li className="panel p-4">
          Checks read Hedera <strong>mainnet</strong>, read-only. Every Docket transaction is on testnet and Sepolia.
        </li>
        <li className="panel p-4">
          Objections are rate-limited: 3 per IP per 10 minutes, 4 per case, 6 an hour in all. They spend testnet HBAR
          from our STAGED guest accounts.
        </li>
        <li className="panel p-4">
          Call the API from your server or agent. Browser pages on other sites are blocked by CORS.
        </li>
        <li className="panel p-4">
          Opening a case for your own trade isn&apos;t public yet: only Docket&apos;s agent opens cases today. You can
          check tokens, read every case and object to an open one.{" "}
          <Link href="/proof" className="draw text-base-content">
            What&apos;s real and what&apos;s staged
          </Link>
        </li>
      </ul>
    </Section>
  </div>
);

export default DocsPage;
