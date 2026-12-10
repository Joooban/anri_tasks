// Plain-language guide shown in the Help panel. Button and page names below
// match what is actually on screen, so keep them in step with the UI.
export const SUPPORT_EMAIL = "eizoufilms@gmail.com";

export const HELP_TOPICS: { question: string; answer: string }[] = [
  {
    question: "How do I create a task and set who approves it?",
    answer:
      'Click "+ New Task" at the bottom of the left menu (on a phone, tap the menu button at the top left first). Type a title and a short description, pick a deadline, then under the assignee chain click "+ Add assignee to chain" for each person or department who must act, in order. The first one starts the work, and when they finish it passes to the next. Click "Create Task" when done. Only the Boss, Supervisors and Department heads see the "+ New Task" button.',
  },
  {
    question: "How do I find the tasks assigned to me?",
    answer:
      'Click "Tasks" in the left menu. Your tasks are listed there. Click any task to open it and see its steps, comments and files. Your own dashboard also lists what needs your attention. A task only shows up for you once the step before yours is finished.',
  },
  {
    question: "How do I finish my step or approve a task?",
    answer:
      'Open the task. When it is your turn you will see a green "Mark done" button (or "Submit for confirmation" if someone must check your work). Click it and the task moves to the next person. If you cannot continue, click "Mark blocked" and write the reason so others can see why it is waiting.',
  },
  {
    question: "What does the Dashboard show?",
    answer:
      'The Dashboard is the first page after you sign in. It gives you a quick picture: tasks that need your attention, tasks in progress, recent announcements and what is coming up. Click "Dashboard" in the left menu at any time to come back to it.',
  },
  {
    question: "How do I use the Calendar?",
    answer:
      'Click "Calendar" in the left menu. Tasks appear on the day they are due, coloured by the department currently working on them. Click a task on the calendar to open it.',
  },
  {
    question: "How do I send a message to someone?",
    answer:
      'Click "Messages" in the left menu, then "New message". Pick the person, click "Start", type your message at the bottom and click "Send". A blue number next to Messages means you have unread messages.',
  },
  {
    question: "How do I post an announcement?",
    answer:
      'Click "Announcements" in the left menu. If you are allowed to post, a form appears at the top: write your message and click "Post". Everyone it is meant for will see it on the Announcements page and on their Dashboard. If you do not see the form, your account is not set up to post announcements.',
  },
  {
    question: "How do I download the PDF certificate of a finished task?",
    answer:
      'Open a task that is marked done. A gold "Download PDF" button appears at the top of the task. Click it to get a PDF record of the task, its steps and who completed them. Each one carries a reference number that looks like ANRI-TASK-2026-000123. The button only appears on completed tasks.',
  },
  {
    question: "Where do I find company forms?",
    answer:
      'Click "Forms" in the left menu to see the forms for your department. Click a form to download it, fill it in on your computer with Word or Excel, then print it. Inside any task, the "Related forms" section shows the forms of every department involved in that task, one collapsible section per department. Click a department to open its list.',
  },
  {
    question: "Who do I contact if something is wrong?",
    answer: `For anything about how the system works, such as a button that does nothing, a page that will not load or a change you would like made, email ${SUPPORT_EMAIL}. For questions about a task itself, use the comments on that task or send a message to the person involved.`,
  },
];
