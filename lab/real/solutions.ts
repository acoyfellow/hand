import type { Page } from "playwright";

/** Hand-written UI solutions, one per task. They only prove that each published check can pass
 * after the task is really done through the page. No planner ever sees this file. */
type Solve = (p: Page) => Promise<unknown>;
const wait = (p: Page, ms: number) => p.waitForTimeout(ms);
const button = (p: Page, name: string | RegExp, exact = false) => p.getByRole("button", { name, exact });
const pick = async (p: Page, name: string | RegExp) => p.getByRole("option", { name, exact: typeof name === "string" }).first().click();

const flight =
  (f: { from: string; to: string; day: string; time: RegExp; first: string; last: string; month: string; dob: [string, string]; sex: RegExp; seat: boolean; pay: Record<string, string> }): Solve =>
  async (p) => {
    await p.getByRole("radio", { name: "One-way" }).check({ force: true });
    for (const [label, city] of [["Origin", f.from], ["Destination", f.to]] as const) {
      await p.getByRole("combobox", { name: label }).fill(city);
      await wait(p, 800);
      await pick(p, new RegExp(city));
    }
    await p.locator(".custom-datepicker-input").click();
    await p.locator("select").nth(1).selectOption("2024");
    await p.locator("select").nth(0).selectOption({ label: "December" });
    await pick(p, new RegExp(f.day));
    await p.keyboard.press("Escape");
    await button(p, "Find flights").click();
    await p.waitForURL(/choose-flight/);
    await wait(p, 4000);
    await p.getByRole("listitem").filter({ hasText: f.time }).getByRole("button", { name: /Select Basic Economy/ }).first().click();
    await p.locator("[name=firstName]").fill(f.first);
    await p.locator("[name=lastName]").fill(f.last);
    await p.locator("[name=day]").fill(f.dob[0]);
    await p.locator("[name=year]").fill(f.dob[1]);
    await p.getByRole("combobox", { name: "Month" }).click();
    await pick(p, new RegExp(f.month));
    await p.getByRole("combobox", { name: /gender/i }).click();
    await pick(p, f.sex);
    await button(p, "Continue").click();
    await p.waitForURL(/book-flight/);
    await wait(p, 2500);
    await button(p, "Continue").last().click();
    await p.waitForURL(/seatmap/);
    await wait(p, 2500);
    if (f.seat) await p.locator("td input:not([disabled])").nth(2).click({ force: true });
    await wait(p, 500);
    await button(p, "Continue to payment").click();
    await p.waitForURL(/checkout/);
    await wait(p, 2000);
    await p.locator("[name=insurance]").nth(1).check({ force: true });
    for (const [k, v] of Object.entries(f.pay)) await p.locator(`[name=${k}]`).fill(v);
    await button(p, "Buy now").click();
    await wait(p, 9000);
  };

const reserveTable = async (p: Page) => {
  await p.waitForURL(/booking/);
  await wait(p, 2000);
  await p.getByRole("textbox").first().fill("4155551234");
  await button(p, "Complete reservation").click();
  await wait(p, 2500);
};
const bookStay = async (p: Page, stay: RegExp, add: string[] = []) => {
  // Stays open in a new tab.
  const [tab] = await Promise.all([p.context().waitForEvent("page"), p.locator("a[href*='/stay/']").filter({ hasText: stay }).last().click()]);
  p = tab;
  await p.waitForLoadState();
  await wait(p, 2000);
  if (add.length) {
    await p.getByRole("textbox", { name: "GUESTS" }).click();
    for (const kind of add) await button(p, `Add ${kind} guest`).click();
    await p.locator("body").click({ position: { x: 400, y: 760 } });
  }
  await button(p, "Reserve stay").click();
  await p.waitForURL(/\/book/);
  await p.getByRole("textbox", { name: "Card number" }).fill("4242424242424242");
  await p.getByRole("textbox", { name: "Expiration" }).fill("12/29");
  await p.getByRole("textbox", { name: "CVV" }).fill("123");
  await p.getByRole("textbox", { name: "ZIP code" }).fill("94105");
  await button(p, "Confirm and pay").click();
  await wait(p, 3000);
};

const tour = async (p: Page, o: { city: string; type?: string; max: string; home: RegExp; day?: string; time: string; who: [string, string, string] }) => {
  await p.getByRole("textbox").first().fill(o.city);
  await wait(p, 500);
  await p.keyboard.press("Enter");
  await p.waitForURL(/homes/);
  await wait(p, 2000);
  if (o.type) {
    await button(p, "Home Type").click();
    await p.getByRole("checkbox", { name: o.type }).check();
    await button(p, "Apply").click();
    await wait(p, 1500);
  }
  await button(p, "Price").click();
  await p.locator("[role=presentation] select").nth(1).selectOption({ label: o.max });
  await p.locator("[role=presentation] button").last().click();
  await wait(p, 2500);
  await p.getByRole("link", { name: o.home }).first().click();
  await button(p, /Request a tour/).click();
  await wait(p, 1000);
  if (o.day) await button(p, new RegExp(o.day)).click();
  await p.locator("[role=combobox]").last().click();
  await pick(p, o.time);
  await button(p, "Next", true).click();
  await wait(p, 800);
  const fields = p.locator("[role=dialog] input[type=text], [role=presentation] input[type=text]");
  for (let i = 0; i < 3; i++) await fields.nth(i).fill(o.who[i]!);
  await button(p, "Request Tour", true).click();
  await wait(p, 1200);
  await p.getByText("0-3 months").click();
  await p.getByText("No, I haven").click();
  await button(p, "Done").click();
  await wait(p, 1500);
};

const order = async (p: Page, o: { search: string; store: string | RegExp; item: string; size?: RegExp; extra?: number; ship?: (p: Page) => Promise<unknown> }) => {
  await p.getByPlaceholder("Search Dashdish").fill(o.search);
  await p.keyboard.press("Enter");
  await wait(p, 1500);
  await p.getByText(o.store).first().click();
  await p.waitForURL(/\/store\//);
  await wait(p, 1500);
  const card = p.getByText(o.item, { exact: true }).last().locator('xpath=ancestor::*[contains(@class,"MuiCard-root")][1]');
  await card.scrollIntoViewIfNeeded();
  await card.getByText("Add", { exact: true }).click();
  await wait(p, 800);
  if (o.size) await p.getByRole("radio", { name: o.size }).check();
  for (let i = 0; i < (o.extra ?? 0); i++) await button(p, "+", true).click();
  await button(p, /Add to cart/).click();
  await wait(p, 900);
  await p.locator("header button").last().click();
  await p.waitForURL(/checkout/).catch(() => undefined);
  await wait(p, 1200);
  await o.ship?.(p);
  await button(p, /Place Order/).first().click();
  await wait(p, 2500);
};

const ride = async (p: Page, from: [string, RegExp], to: [string, RegExp], car: RegExp, at?: string) => {
  for (const [label, [text, option]] of [["Enter Location", from], ["Enter Destination", to]] as const) {
    await p.getByRole("combobox", { name: label }).fill(text);
    await wait(p, 1300);
    await pick(p, option);
  }
  await button(p, "See prices").click();
  await p.waitForURL(/ride\/trip/);
  await wait(p, 4500);
  if (at) {
    await p.getByText(/Pickup now/i).first().click();
    await wait(p, 2000);
    await p.getByRole("combobox").filter({ hasText: /AM|PM/ }).first().click();
    await p.getByRole("option", { name: at }).click();
    await wait(p, 500);
    await button(p, "Next").click();
    await wait(p, 2000);
    await button(p, /^Search/).first().click();
    await wait(p, 4000);
  }
  await p.getByRole("listitem", { name: car }).click();
  await wait(p, 500);
  await button(p, /Request|Reserve|Schedule/).last().click();
  await wait(p, 9000);
};

const job = async (p: Page, title: string, skills: string[], text: string) => {
  await button(p, "Post a job").first().click();
  await p.waitForURL(/job-post/);
  await wait(p, 1500);
  await p.locator("[name=title]").fill(title);
  await button(p, /Next/).click();
  await wait(p, 900);
  for (const s of skills) {
    const box = p.locator("input:visible").last();
    await box.fill(s);
    await wait(p, 700);
    const exact = p.getByRole("option", { name: s, exact: true });
    if (await exact.count()) await exact.first().click();
    else await box.press("Enter");
    await wait(p, 300);
  }
  await button(p, /Next/).click();
  await wait(p, 900);
  for (const r of [/Medium/, /1 to 3 months/, /Intermediate/, /No, not/]) await p.getByRole("radio", { name: r }).check();
  await button(p, /Next/).click();
  await wait(p, 900);
  await p.locator("input[type=number]").nth(0).fill("40");
  await p.locator("input[type=number]").nth(1).fill("60");
  await button(p, /Next/).click();
  await wait(p, 900);
  await p.getByRole("textbox").last().fill(text);
  await button(p, "Submit Job Post").click();
  await wait(p, 2000);
};

const post = async (p: Page, text: string) => {
  await button(p, "Start a post").click();
  await wait(p, 900);
  await p.locator("[role=dialog] textarea:visible, [role=dialog] [contenteditable=true], [role=presentation] textarea:visible").first().fill(text);
  await p.getByRole("button", { name: "Post", exact: true }).last().click();
  await wait(p, 2000);
};

export const SOLUTIONS: Record<string, Solve> = {
  "fly-unified-6": flight({ from: "Austin", to: "Pittsburgh", day: "December 11th, 2024", time: /8:00 AM/, first: "Alice", last: "Brown", month: "May", dob: ["20", "1992"], sex: /^Female/, seat: true,
    pay: { cardNumber: "378342143523967", expDate: "09/27", securityCode: "332", nameOnCard: "Alice Brown", billingAddress1: "789 Pine St", city: "Los Angeles", state: "CA", zip: "90012", phonenumber: "555-456-7890", email: "alicebrown@example.com" } }),
  "zilloft-3": (p) => tour(p, { city: "San Diego", max: "$150,000", home: /San Diego/, time: "2:00 PM", who: ["John Doe", "johndoe@example.com", "555-123-4567"] }),
  "zilloft-6": (p) => tour(p, { city: "San Francisco", type: "Condos/Co-ops", max: "$300,000", home: /Capalina/, day: "Jul 19", time: "4:00 PM", who: ["Sarah Brown", "sarahbrown@example.com", "555-987-6543"] }),
  "gocalendar-4": async (p) => {
    await p.getByText("Team Check-In").first().click();
    await button(p, "Edit event").click();
    await wait(p, 1000);
    await p.getByRole("textbox", { name: /title/i }).first().fill("Project Kickoff");
    await p.getByRole("textbox", { name: /location/i }).first().fill("Zoom");
    await button(p, /Save/).first().click();
    await wait(p, 1000);
  },
  "gocalendar-1": async (p) => {
    await p.getByRole("gridcell", { name: "19", exact: true }).first().click();
    await button(p, "Create event menu").click();
    await p.getByRole("menuitem", { name: "Create event" }).click();
    await p.getByRole("textbox", { name: "Add title" }).fill("Team Meeting");
    await p.getByRole("textbox", { name: "Add location" }).fill("Conference Room A");
    await p.getByText("Friday, July 19", { exact: true }).click();
    await p.getByText("12:00am", { exact: true }).click();
    await p.getByRole("menuitem", { name: "Select 2:00pm" }).click();
    await p.getByText("1:00am", { exact: true }).click();
    await p.getByRole("menuitem", { name: "Select 2:30pm" }).click();
    await button(p, "Save event").click();
    await wait(p, 1000);
  },
  "gocalendar-3": async (p) => {
    await p.getByText("Breakfast Meeting with Client").first().click();
    await button(p, "Delete event").click();
    await wait(p, 1200);
  },
  "opendining-10": async (p) => {
    await p.locator("a[href^='/booking?index=3f1d4cc8']").first().click();
    await reserveTable(p);
  },
  "opendining-8": async (p) => {
    await p.locator("a[href^='/booking?index=6d5099e8']").first().click();
    await reserveTable(p);
  },
  "opendining-5": async (p) => {
    const slots = p.locator("a[href^='/booking']").filter({ hasText: /PM/ });
    const card = p.locator("a[href^='/r/']").filter({ hasText: "Ocean Breeze" }).first();
    const index = (await card.getAttribute("href"))!.split("/r/")[1]!;
    await slots.and(p.locator(`[href*='${index}']`)).nth(1).click();
    await reserveTable(p);
  },
  "staynb-2": (p) => bookStay(p, /Cabin in the woods/, ["Adults", "Children", "Children"]),
  "staynb-6": (p) => bookStay(p, /\$14\.00/),
  "staynb-8": (p) => bookStay(p, /Parisian Charm/),
  "dashdish-7": (p) => order(p, { search: "Dragon", store: "DragonEats", item: "Mushroom Swiss Burger", size: /Large/, ship: () => button(p, /^Express/).click() }),
  "dashdish-5": (p) => order(p, { search: "Man vs", store: "Man vs. Fries", item: "Loaded Bacon Cheese Fries", extra: 2, ship: () => p.getByText("Pickup", { exact: true }).first().click() }),
  "dashdish-2": (p) => order(p, { search: "Papa", store: /Papa Johns/, item: "Pepperoni Pizza", size: /Medium/ }),
  "gomail-5": async (p) => {
    await wait(p, 5000);
    await p.getByText("Compose", { exact: true }).click();
    await p.getByPlaceholder("Recipients").fill("jane.doe@example.com");
    await p.keyboard.press("Enter");
    await p.getByPlaceholder("Subject").fill("Weekly Update");
    await p.locator("[role=dialog] button.MuiButton-contained").nth(1).click();
    await button(p, "Pick a custom").click();
    const when = p.getByPlaceholder("MM/DD/YYYY hh:mm aa");
    const next = new Date();
    next.setDate(next.getDate() + ((8 - next.getDay()) % 7 || 7));
    await when.click();
    await p.keyboard.press("Control+a");
    await p.keyboard.type(`${String(next.getMonth() + 1).padStart(2, "0")}${String(next.getDate()).padStart(2, "0")}${next.getFullYear()}0900AM`);
    await button(p, "Schedule send for the selected").click();
    await wait(p, 1000);
  },
  "gomail-7": async (p) => {
    await wait(p, 5000);
    await p.getByRole("listitem", { name: /Leadership Articles/ }).getByRole("checkbox").check();
    await p.locator("[aria-label=Delete]").first().click();
    await wait(p, 800);
  },
  "gomail-2": async (p) => {
    await wait(p, 5000);
    await p.getByRole("listitem", { name: /^Email from/ }).first().click();
    await wait(p, 1500);
  },
  "networkin-1": (p) => post(p, "Three AI trends for 2025: agents, multimodal models and on-device AI. Each will change the job market."),
  "networkin-10": async (p) => {
    await p.getByRole("link", { name: /Messaging/ }).click();
    await wait(p, 2000);
    await p.locator("textarea:visible, [contenteditable=true]:visible").first().fill("Following up on my last message, do you have time this week?");
    await button(p, "Send", true).last().click();
    await wait(p, 1500);
  },
  "networkin-3": (p) => post(p, "Join our networking event on March 5, an evening for engineers and founders to meet and share work."),
  "topwork-1": (p) => job(p, "Frontend Developer", ["React", "TypeScript"], "Frontend work in React and TypeScript, 1 to 3 months."),
  "topwork-3": (p) => job(p, "Full-Stack Developer", ["Java", "Spring Boot", "Angular", "MySQL", "Docker", "Kubernetes", "Jenkins"], "Enterprise microservices in Java, Spring Boot and Angular."),
  "topwork-2": (p) => job(p, "Backend Developer", ["Python", "Django", "Flask", "PostgreSQL", "Docker", "AWS", "CI/CD"], "High-performance web application backend."),
  "udriver-10": (p) => ride(p, ["de Young", /de Young/], ["Waterbar", /Waterbar/], /^Comfort/, "04:00 PM"),
  "udriver-6": (p) => ride(p, ["Palace Hotel", /Palace Hotel/], ["Osha Thai", /Osha Thai/], /^UdriverXL/),
  "udriver-11": (p) => ride(p, ["Pacific Catch", /Chestnut/], ["333 Fremont", /333 Fremont/], /^Comfort/),
};
