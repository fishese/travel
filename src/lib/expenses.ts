import { useSetting } from './useSetting'

export interface Expense {
  id: string
  tripId?: string
  date: string
  amount: number
  currency: string
  note: string
}

const EMPTY_EXPENSES: Expense[] = []

export function useSavedExpenses() {
  return useSetting<Expense[]>('travel_expenses', EMPTY_EXPENSES)
}
