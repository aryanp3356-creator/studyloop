import { MS_PER_DAY } from "./sm2";
import type { StudyConcept } from "./types";

export const SAMPLE_OS_LECTURE_NOTES = `[Page 1]
Virtual Memory & Address Space Isolation
Modern operating systems give every process the illusion of owning a private, contiguous block of memory called a virtual address space. In reality, physical RAM is shared across processes and divided into fixed-size frames (typically 4 KB), while virtual memory is divided into matching pages. The hardware Memory Management Unit (MMU) translates virtual addresses to physical frame addresses on every memory access using per-process page tables managed by the kernel. Because process A's page table only maps frames allocated to process A, one buggy or malicious process cannot read or overwrite another process's physical memory. Importantly, virtual memory provides address-space isolation and flexible allocation even when a system has no swap disk enabled.

[Page 2]
Demand Paging & Page Faults
To avoid loading an entire program into RAM at startup, the kernel marks not-yet-loaded virtual pages as invalid (not present) in the page table. When a running instruction accesses an unmapped or swapped-out page, the CPU raises a page fault trap into the OS kernel — this is a normal control-flow event, not a hardware failure. The kernel checks whether the access is legal (for instance, backed by a file or anonymous zero-fill region); if legal, it allocates a free physical frame, reads the page from disk (or zeroes it), updates the page table entry's present bit, and restarts the faulting instruction. Only an illegal access (such as dereferencing NULL or writing to a read-only code page) triggers a segmentation fault (SIGSEGV).

Translation Lookaside Buffer (TLB) & Locality
Because page tables live in main memory, translating every virtual address via a multi-level page table walk would multiply memory latency. The CPU avoids this overhead using the Translation Lookaside Buffer (TLB), a small, fast hardware associative cache inside the MMU that caches recent virtual-page-to-physical-frame translations. Because programs exhibit strong temporal and spatial locality, TLB hit rates typically exceed 98%. On a context switch between processes, the OS must flush non-global TLB entries or tag them with Address Space Identifiers (ASIDs) so one process does not reuse stale translations from another.

[Page 3]
Thrashing & Working Set Model
Adding more concurrent processes initially raises CPU utilization, but beyond a point the combined working sets of active processes exceed available physical RAM frames. When frames are constantly evicted before they can be reused, processes spend most of their time waiting on disk I/O for back-to-back page faults — a collapse known as thrashing. During thrashing, CPU utilization actually plummets toward zero even though the system feels frozen, because runnable threads are blocked waiting on paging I/O. Operating systems prevent thrashing using working-set tracking or page-fault frequency control: if the global page fault rate spikes above a threshold, the scheduler suspends (swaps out) select processes to free frames for the remaining working sets.

[Page 4]
Preemptive Scheduling & Context Switching
Under cooperative scheduling, a thread keeps the CPU until it voluntarily yields or blocks on I/O, meaning a single infinite loop can starve the entire machine. Preemptive schedulers avoid this by configuring a periodic hardware timer interrupt that traps into the kernel, allowing the scheduler to save the current thread's register state and program counter into its Process/Thread Control Block (PCB) and dispatch another ready thread. While preemption guarantees fairness and bounded interactive latency, frequent context switches incur direct register-save overhead plus indirect cache and TLB cold-miss penalties.

Copy-on-Write (CoW) fork()
When a Unix process calls fork(), duplicating every physical page of a multi-gigabyte parent process would be wasteful, especially when the child immediately calls exec(). Instead, the kernel copies only the parent's page table entries, marks shared writable pages as read-only in both parent and child, and increments each physical frame's reference count. Both processes read the shared physical frames at full speed until either attempts a write, which triggers a protection fault; the kernel then allocates a fresh private copy of only that modified page and restores write permission.`;

export const SAMPLE_BIOLOGY_LECTURE_NOTES = `[Page 1]
Glycolysis & Substrate-Level Phosphorylation
Glycolysis takes place in the cytosol and splits one six-carbon glucose molecule into two three-carbon pyruvate molecules without requiring oxygen. Although the pathway invests 2 ATP in the energy-investment phase to phosphorylate intermediates and trap glucose inside the cell, it yields 4 ATP via substrate-level phosphorylation and 2 NADH, leaving a net gain of 2 ATP and 2 NADH per glucose. Because oxygen is not a reactant in glycolysis, cells can keep generating ATP anaerobically as long as NAD+ is regenerated by fermentation.

[Page 2]
Chemiosmosis & the Proton-Motive Force
In aerobic respiration, electrons from NADH and FADH2 travel down the inner mitochondrial membrane's electron transport chain, releasing free energy that pumps H+ protons from the mitochondrial matrix into the intermembrane space. This electrochemical gradient — combining a pH difference and an electrical charge gradient — stores potential energy known as the proton-motive force. Protons flow back into the matrix down their gradient through ATP synthase, driving conformational rotation in the F1 rotor to phosphorylate ADP into ATP (oxidative phosphorylation).

[Page 3]
G-Protein Coupled Receptors (GPCRs) & Second Messengers
When an extracellular hydrophilic ligand binds a transmembrane GPCR, the receptor changes conformation and acts as a guanine nucleotide exchange factor (GEF), causing the bound G-alpha subunit to release GDP and bind GTP. The activated G-alpha-GTP dissociates from G-beta-gamma and stimulates effector enzymes such as adenylyl cyclase, which converts ATP into cyclic AMP (cAMP). Second messengers like cAMP amplify a single receptor binding event by activating Protein Kinase A (PKA) to phosphorylate many downstream target enzymes.`;

export function buildSampleOSDeck(now: Date = new Date()): StudyConcept[] {
  const iso = (offsetDays: number, offsetHours = 0) =>
    new Date(
      now.getTime() + offsetDays * MS_PER_DAY + offsetHours * 3_600_000
    ).toISOString();

  const vmDue = iso(0, -1);
  const pfDue = iso(-1);
  const tlbDue = iso(0, -2);
  const thDue = iso(0, -0.5);
  const cowDue = iso(0, -1);
  const psDue = iso(2);
  const asidDue = iso(4);

  return [
    {
      id: "sample-vm-isolation",
      deckId: "deck-sample-os",
      deckTitle: "OS 301 · Virtual Memory & Scheduling",
      title: "Virtual Memory & Address Isolation",
      summary:
        "How per-process page tables and the MMU translate virtual pages to physical frames to isolate process memory without requiring swap.",
      sourceQuote:
        "The hardware Memory Management Unit (MMU) translates virtual addresses to physical frame addresses on every memory access using per-process page tables managed by the kernel. Because process A's page table only maps frames allocated to process A, one buggy or malicious process cannot read or overwrite another process's physical memory.",
      pageNumber: 1,
      rubric: [
        {
          id: "vm-r1",
          criterion: "Virtual-to-physical indirection",
          keyIdea:
            "Programs use virtual addresses/pages that hardware MMU + kernel page tables map to physical RAM frames.",
        },
        {
          id: "vm-r2",
          criterion: "Inter-process memory isolation",
          keyIdea:
            "Each process has its own page table mapping only its allocated frames, preventing cross-process reads or writes.",
        },
        {
          id: "vm-r3",
          criterion: "Not synonymous with disk swap",
          keyIdea:
            "Virtual memory provides isolation and mapping in RAM even when no swap disk is configured.",
        },
      ],
      schedule: {
        easinessFactor: 2.5,
        intervalDays: 0,
        repetitions: 0,
        lastReviewedAt: null,
        dueAt: vmDue,
        nextReviewAt: vmDue,
      },
      pastMisconceptions: [],
      attempts: [],
      createdAt: iso(-2),
    },
    {
      id: "sample-page-faults",
      deckId: "deck-sample-os",
      deckTitle: "OS 301 · Virtual Memory & Scheduling",
      title: "Demand Paging & Page Faults",
      summary:
        "Why a page fault is a normal OS trap to load valid unmapped pages on demand rather than a crash or hardware error.",
      sourceQuote:
        "When a running instruction accesses an unmapped or swapped-out page, the CPU raises a page fault trap into the OS kernel — this is a normal control-flow event, not a hardware failure.",
      pageNumber: 2,
      rubric: [
        {
          id: "pf-r1",
          criterion: "Normal trap vs hardware failure",
          keyIdea:
            "A page fault is a routine CPU trap into the kernel when a page's present bit is clear, not a hardware failure or crash.",
        },
        {
          id: "pf-r2",
          criterion: "Kernel resolution steps",
          keyIdea:
            "The OS validates the access, allocates a physical frame, loads/zeroes the page, updates the page table, and restarts the instruction.",
        },
        {
          id: "pf-r3",
          criterion: "Legal fault vs segfault",
          keyIdea:
            "Only illegal accesses (e.g. NULL dereference or writing read-only code) cause SIGSEGV.",
        },
      ],
      schedule: {
        easinessFactor: 2.36,
        intervalDays: 1,
        repetitions: 0,
        lastReviewedAt: iso(-2),
        dueAt: pfDue,
        nextReviewAt: pfDue,
      },
      pastMisconceptions: [
        {
          key: "page-fault-crash-hardware",
          label: "Page fault means program crash or hardware defect",
          explanation:
            "Earlier attempt treated any page fault as a fatal memory error like a segfault.",
          correction:
            "Most page faults are routine demand-paging traps handled transparently by the OS kernel before restarting the instruction.",
        },
      ],
      attempts: [
        {
          id: "att-sample-pf-1",
          timestamp: iso(-2),
          question:
            "What happens when a process accesses a virtual page whose present bit is 0?",
          depthTier: "recall",
          studentAnswer:
            "The CPU crashes the process with a segmentation fault because the memory hardware failed to find the address.",
          studentConfidence: 4,
          calibrationQuadrant: "blind_spot",
          calibrationGap: 3,
          blindSpotAdjusted: true,
          aiGrade: 1,
          finalGrade: 1,
          wasOverridden: false,
          attemptStatus: "graded",
          isSample: true,
          confidence: 0.91,
          evidenceChecks: [
            {
              rubricPointId: "pf-r1",
              criterion: "Normal trap vs hardware failure",
              status: "missed",
              evidence: "Described page fault as a crash and hardware failure.",
            },
            {
              rubricPointId: "pf-r2",
              criterion: "Kernel resolution steps",
              status: "missed",
              evidence: "Omitted frame allocation, page load, and instruction restart.",
            },
            {
              rubricPointId: "pf-r3",
              criterion: "Legal fault vs segfault",
              status: "missed",
              evidence: "Equated all unmapped page traps with SIGSEGV.",
            },
          ],
          misconceptions: [
            {
              key: "page-fault-crash-hardware",
              label: "Page fault means program crash or hardware defect",
              explanation:
                "Treated a normal demand-paging trap as a fatal hardware/segmentation failure.",
              correction:
                "A page fault is a normal OS trap; only illegal accesses trigger SIGSEGV.",
            },
          ],
          feedbackSummary:
            "Separate normal demand-paging traps from illegal memory accesses (SIGSEGV).",
          mode: "demo",
        },
      ],
      createdAt: iso(-3),
    },
    {
      id: "sample-tlb-locality",
      deckId: "deck-sample-os",
      deckTitle: "OS 301 · Virtual Memory & Scheduling",
      title: "TLB & Locality of Reference",
      summary:
        "How the MMU's Translation Lookaside Buffer caches recent page translations and why context switches must flush or ASID-tag entries.",
      sourceQuote:
        "The CPU avoids this overhead using the Translation Lookaside Buffer (TLB), a small, fast hardware associative cache inside the MMU that caches recent virtual-page-to-physical-frame translations.",
      pageNumber: 2,
      rubric: [
        {
          id: "tlb-r1",
          criterion: "Role of the TLB",
          keyIdea:
            "Hardware associative cache storing recent virtual-to-physical page translations to avoid slow page-table walks in RAM.",
        },
        {
          id: "tlb-r2",
          criterion: "Why hit rates stay high",
          keyIdea:
            "Temporal and spatial locality mean repeated accesses cluster around a small set of pages.",
        },
        {
          id: "tlb-r3",
          criterion: "Context-switch safety",
          keyIdea:
            "Translations must be flushed or tagged with ASIDs across process switches to prevent stale cross-process hits.",
        },
      ],
      schedule: {
        easinessFactor: 2.5,
        intervalDays: 1,
        repetitions: 1,
        lastReviewedAt: iso(-1),
        dueAt: tlbDue,
        nextReviewAt: tlbDue,
      },
      pastMisconceptions: [],
      attempts: [
        {
          id: "att-sample-tlb-1",
          timestamp: iso(-1),
          question: "Why does the MMU include a TLB in addition to page tables in RAM?",
          depthTier: "recall",
          studentAnswer:
            "Walking page tables in RAM on every memory access is slow, so the TLB caches recent virtual-to-physical translations.",
          studentConfidence: 3,
          calibrationQuadrant: "underconfident",
          calibrationGap: -1,
          blindSpotAdjusted: false,
          aiGrade: 4,
          finalGrade: 4,
          wasOverridden: false,
          attemptStatus: "graded",
          isSample: true,
          confidence: 0.89,
          evidenceChecks: [
            {
              rubricPointId: "tlb-r1",
              criterion: "Role of the TLB",
              status: "hit",
              evidence: "Explained caching translations to bypass slow RAM page walks.",
            },
            {
              rubricPointId: "tlb-r2",
              criterion: "Why hit rates stay high",
              status: "partial",
              evidence: "Implied repeated accesses, though locality wasn't named explicitly.",
            },
            {
              rubricPointId: "tlb-r3",
              criterion: "Context-switch safety",
              status: "missed",
              evidence: "Did not mention TLB flushes or ASIDs.",
            },
          ],
          misconceptions: [],
          feedbackSummary:
            "Solid core explanation; next time mention locality and ASID/flush behavior on context switch.",
          mode: "demo",
        },
      ],
      createdAt: iso(-3),
    },
    {
      id: "sample-thrashing",
      deckId: "deck-sample-os",
      deckTitle: "OS 301 · Virtual Memory & Scheduling",
      title: "Thrashing & Working Set Control",
      summary:
        "Why overcommitting RAM causes CPU utilization to collapse as threads spend all their time waiting on paging I/O.",
      sourceQuote:
        "During thrashing, CPU utilization actually plummets toward zero even though the system feels frozen, because runnable threads are blocked waiting on paging I/O.",
      pageNumber: 3,
      rubric: [
        {
          id: "th-r1",
          criterion: "Root cause",
          keyIdea:
            "Combined working sets exceed available physical RAM frames, causing continuous evictions and faults.",
        },
        {
          id: "th-r2",
          criterion: "CPU utilization collapses",
          keyIdea:
            "CPU utilization drops sharply (not 100% busy) because threads block waiting on disk paging I/O.",
        },
        {
          id: "th-r3",
          criterion: "Mitigation",
          keyIdea:
            "Use working-set tracking or page-fault frequency to suspend/swap out processes and reduce multiprogramming.",
        },
      ],
      schedule: {
        easinessFactor: 2.5,
        intervalDays: 0,
        repetitions: 0,
        lastReviewedAt: null,
        dueAt: thDue,
        nextReviewAt: thDue,
      },
      pastMisconceptions: [],
      attempts: [],
      createdAt: iso(-1),
    },
    {
      id: "sample-cow-fork",
      deckId: "deck-sample-os",
      deckTitle: "OS 301 · Virtual Memory & Scheduling",
      title: "Copy-on-Write (CoW) fork()",
      summary:
        "Deferring physical page duplication during fork() via shared read-only mappings until either process writes.",
      sourceQuote:
        "Instead, the kernel copies only the parent's page table entries, marks shared writable pages as read-only in both parent and child, and increments each physical frame's reference count.",
      pageNumber: 4,
      rubric: [
        {
          id: "cow-r1",
          criterion: "Initial shared mapping",
          keyIdea:
            "fork() duplicates page table entries pointing to the same physical frames and marks writable pages read-only.",
        },
        {
          id: "cow-r2",
          criterion: "Lazy copy on write fault",
          keyIdea:
            "A write triggers a protection fault; only then does the kernel copy that single page into a new writable frame.",
        },
        {
          id: "cow-r3",
          criterion: "Performance benefit with exec()",
          keyIdea:
            "Avoids copying huge memory footprints when the child immediately replaces its address space via exec().",
        },
      ],
      schedule: {
        easinessFactor: 2.6,
        intervalDays: 16,
        repetitions: 3,
        lastReviewedAt: iso(-16),
        dueAt: cowDue,
        nextReviewAt: cowDue,
      },
      pastMisconceptions: [],
      attempts: [
        {
          id: "att-sample-cow-1",
          timestamp: iso(-16),
          question: "How does Copy-on-Write avoid copying all RAM during fork()?",
          depthTier: "explain",
          studentAnswer:
            "It shares physical frames marked read-only and copies a page lazily only if parent or child writes to it.",
          studentConfidence: 5,
          calibrationQuadrant: "mastered",
          calibrationGap: 0,
          blindSpotAdjusted: false,
          aiGrade: 5,
          finalGrade: 5,
          wasOverridden: false,
          attemptStatus: "graded",
          isSample: true,
          confidence: 0.94,
          evidenceChecks: [
            {
              rubricPointId: "cow-r1",
              criterion: "Initial shared mapping",
              status: "hit",
              evidence: "Described shared read-only mappings.",
            },
            {
              rubricPointId: "cow-r2",
              criterion: "Lazy copy on write fault",
              status: "hit",
              evidence: "Explained lazy per-page copy upon write.",
            },
            {
              rubricPointId: "cow-r3",
              criterion: "Performance benefit with exec()",
              status: "hit",
              evidence: "Captured avoidance of bulk copying.",
            },
          ],
          misconceptions: [],
          feedbackSummary: "Crisp explanation of lazy page duplication.",
          mode: "demo",
        },
      ],
      createdAt: iso(-20),
    },
    {
      id: "sample-preemptive-sched",
      deckId: "deck-sample-os",
      deckTitle: "OS 301 · Virtual Memory & Scheduling",
      title: "Preemptive vs Cooperative Scheduling",
      summary:
        "Using periodic hardware timer interrupts to enforce fair CPU sharing and bounded latency despite uncooperative threads.",
      sourceQuote:
        "Preemptive schedulers avoid this by configuring a periodic hardware timer interrupt that traps into the kernel, allowing the scheduler to save the current thread's register state and program counter into its Process/Thread Control Block (PCB) and dispatch another ready thread.",
      pageNumber: 4,
      rubric: [
        {
          id: "ps-r1",
          criterion: "Timer interrupt mechanism",
          keyIdea:
            "Periodic hardware timer interrupts forcibly return control to the kernel scheduler without waiting for a yield.",
        },
        {
          id: "ps-r2",
          criterion: "State preservation",
          keyIdea:
            "Registers and program counter are saved into the thread/process control block (PCB/TCB) on context switch.",
        },
        {
          id: "ps-r3",
          criterion: "Fairness vs overhead tradeoff",
          keyIdea:
            "Prevents CPU starvation by infinite loops, at the cost of register-save and cache/TLB warm-up overhead.",
        },
      ],
      schedule: {
        easinessFactor: 2.5,
        intervalDays: 2,
        repetitions: 1,
        lastReviewedAt: iso(-1),
        dueAt: psDue,
        nextReviewAt: psDue,
      },
      pastMisconceptions: [],
      attempts: [],
      createdAt: iso(-2),
    },
    {
      id: "sample-working-set-asid",
      deckId: "deck-sample-os",
      deckTitle: "OS 301 · Virtual Memory & Scheduling",
      title: "ASID Tagging vs TLB Flushing",
      summary:
        "Avoiding full TLB cold misses across context switches by tagging cached translations with Address Space Identifiers.",
      sourceQuote:
        "On a context switch between processes, the OS must flush non-global TLB entries or tag them with Address Space Identifiers (ASIDs) so one process does not reuse stale translations from another.",
      pageNumber: 2,
      rubric: [
        {
          id: "asid-r1",
          criterion: "Hazard without isolation",
          keyIdea:
            "Same virtual address in two processes maps to different physical frames, so sharing untagged TLB entries leaks/corrupts memory.",
        },
        {
          id: "asid-r2",
          criterion: "ASID benefit",
          keyIdea:
            "Tagging TLB entries with per-process ASIDs lets multiple processes' translations coexist without flushing on every switch.",
        },
      ],
      schedule: {
        easinessFactor: 2.6,
        intervalDays: 4,
        repetitions: 2,
        lastReviewedAt: iso(-1),
        dueAt: asidDue,
        nextReviewAt: asidDue,
      },
      pastMisconceptions: [],
      attempts: [],
      createdAt: iso(-5),
    },
  ];
}
