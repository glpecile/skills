const day = new Intl.DateTimeFormat('en', { day: 'numeric', month: 'short', year: 'numeric' })

export const formatDay = (iso: string) => day.format(new Date(iso))
