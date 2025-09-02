'use client'

import { useState, useEffect, useCallback, useMemo } from "react"
import { useRouter } from "next/navigation"
import { Calendar as CalendarIcon, MoreHorizontal, Wallet, Target, PlusCircle, Download } from "lucide-react"
import { format, startOfMonth, endOfMonth } from "date-fns"
import { DateRange } from "react-day-picker"
import { cn } from "@/lib/utils"
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer, PieChart, Pie, Cell } from 'recharts';
import Papa from 'papaparse';


import { Button } from "@/components/ui/button"
import { createClient } from "@/lib/supabase/client"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Calendar } from "@/components/ui/calendar"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Progress } from "@/components/ui/progress"
import { ThemeToggle } from "@/components/theme-toggle"


// Define types for our data structures
type Profile = {
    id: string;
    subscription_status: string | null;
}

type Account = {
  id: string;
  name: string;
  balance: number;
}

type Transaction = {
  id: string;
  created_at: string;
  category: string | null;
  amount: number;
  account_id: string;
  accounts: { name: string } | null; // Joined data
}

type Budget = {
    id: string;
    category: string;
    amount: number;
    start_date: string;
    end_date: string;
    spent?: number; // Optional field to be calculated
}

type SavingsGoal = {
    id: string;
    name: string;
    target_amount: number;
    current_amount: number;
}

type RecurringTransaction = {
    id: string;
    description: string;
    amount: number;
    category: string;
    frequency: 'weekly' | 'monthly' | 'yearly';
    start_date: string;
    next_due_date: string;
    account_id: string;
}

type CustomCategory = {
    id: string;
    name: string;
    type: 'expense' | 'income';
}

const COLORS = ['#0088FE', '#00C49F', '#FFBB28', '#FF8042', '#AF19FF', '#FF1943'];
const RECORDS_PER_PAGE = 10;

const defaultExpenseCategories = ["Comida", "Transporte", "Vivienda", "Entretenimiento", "Salud", "Ropa", "Educación", "Suscripciones", "Otros Gastos"];
const defaultIncomeCategories = ["Sueldo", "Ventas", "Prestamo", "Regalo", "Otros Ingresos"];

// --- Helper Functions for Currency Formatting ---
const formatCurrency = (value: string) => {
    if (!value) return '';
    const parts = value.split('.');
    parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return parts.join('.');
};

const parseCurrency = (value: string) => {
    return value.replace(/,/g, '');
};
// ---------------------------------------------

// Function to get a consistent color for a category
const categoryColors = [
  'bg-sky-100 text-sky-800 hover:bg-sky-200 dark:bg-sky-900/50 dark:text-sky-300',
  'bg-amber-100 text-amber-800 hover:bg-amber-200 dark:bg-amber-900/50 dark:text-amber-300',
  'bg-emerald-100 text-emerald-800 hover:bg-emerald-200 dark:bg-emerald-900/50 dark:text-emerald-300',
  'bg-rose-100 text-rose-800 hover:bg-rose-200 dark:bg-rose-900/50 dark:text-rose-300',
  'bg-indigo-100 text-indigo-800 hover:bg-indigo-200 dark:bg-indigo-900/50 dark:text-indigo-300',
  'bg-pink-100 text-pink-800 hover:bg-pink-200 dark:bg-pink-900/50 dark:text-pink-300',
  'bg-fuchsia-100 text-fuchsia-800 hover:bg-fuchsia-200 dark:bg-fuchsia-900/50 dark:text-fuchsia-300',
  'bg-slate-100 text-slate-800 hover:bg-slate-200 dark:bg-slate-700 dark:text-slate-300',
];

const getCategoryColor = (category: string | null): string => {
  if (!category) return categoryColors[categoryColors.length - 1]; // Default color for uncategorized
  let hash = 0;
  for (let i = 0; i < category.length; i++) {
    hash = category.charCodeAt(i) + ((hash << 5) - hash);
  }
  const index = Math.abs(hash % (categoryColors.length - 1));
  return categoryColors[index];
};


export default function DashboardPage() {
  const router = useRouter()
  const supabase = createClient()

  // State for data
  const [profile, setProfile] = useState<Profile | null>(null);
  const [accounts, setAccounts] = useState<Account[]>([])
  const [budgets, setBudgets] = useState<Budget[]>([])
  const [savingsGoals, setSavingsGoals] = useState<SavingsGoal[]>([]);
  const [recurringTransactions, setRecurringTransactions] = useState<RecurringTransaction[]>([]);
  const [customCategories, setCustomCategories] = useState<CustomCategory[]>([]);
  const [transactionsForTable, setTransactionsForTable] = useState<Transaction[]>([])
  const [transactionsForCharts, setTransactionsForCharts] = useState<Transaction[]>([])
  const [loading, setLoading] = useState(true)
  const [totalTransactions, setTotalTransactions] = useState(0);
  const [currentPage, setCurrentPage] = useState(0);

  // State for dialogs and actions
  const [transactionToEdit, setTransactionToEdit] = useState<Transaction | null>(null);
  const [transactionToDelete, setTransactionToDelete] = useState<Transaction | null>(null);
  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);
  const [isBudgetDialogOpen, setIsBudgetDialogOpen] = useState(false);
  const [budgetToEdit, setBudgetToEdit] = useState<Budget | null>(null);
  const [budgetToDelete, setBudgetToDelete] = useState<Budget | null>(null);
  const [newBudgetCategory, setNewBudgetCategory] = useState('');
  const [newBudgetAmount, setNewBudgetAmount] = useState('');
  const [budgetPeriod, setBudgetPeriod] = useState<DateRange | undefined>({
    from: startOfMonth(new Date()),
    to: endOfMonth(new Date()),
  });
  const [isRecurringDialogOpen, setIsRecurringDialogOpen] = useState(false);
  const [recurringToEdit, setRecurringToEdit] = useState<RecurringTransaction | null>(null);
  const [recurringToDelete, setRecurringToDelete] = useState<RecurringTransaction | null>(null);
  const [recurringData, setRecurringData] = useState({
      description: '',
      amount: '',
      type: 'expense',
      category: '',
      account_id: '',
      frequency: 'monthly' as 'weekly' | 'monthly' | 'yearly',
      start_date: new Date(),
  });
  const [isGoalDialogOpen, setIsGoalDialogOpen] = useState(false);
  const [goalToEdit, setGoalToEdit] = useState<SavingsGoal | null>(null);
  const [newGoalName, setNewGoalName] = useState('');
  const [newGoalAmount, setNewGoalAmount] = useState('');
  const [isAddSavingsDialogOpen, setIsAddSavingsDialogOpen] = useState(false);
  const [goalToSaveFor, setGoalToSaveFor] = useState<SavingsGoal | null>(null);
  const [savingsAmount, setSavingsAmount] = useState('');
  const [isCategoryDialogOpen, setIsCategoryDialogOpen] = useState(false);
  const [categoryToEdit, setCategoryToEdit] = useState<CustomCategory | null>(null);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [newCategoryType, setNewCategoryType] = useState<'expense' | 'income'>('expense');


  // State for filters
  const [filterAccount, setFilterAccount] = useState('all')
  const [filterCategory, setFilterCategory] = useState('')
  const [filterDate, setFilterDate] = useState<Date | undefined>(undefined)

  // State for the 'Create Account' dialog
  const [isAccountDialogOpen, setIsAccountDialogOpen] = useState(false)
  const [newAccountName, setNewAccountName] = useState('')

  // State for the 'Add Transaction' dialog
  const [isTransactionDialogOpen, setIsTransactionDialogOpen] = useState(false)
  const [selectedAccount, setSelectedAccount] = useState<Account | null>(null)
  const [amount, setAmount] = useState('')
  const [type, setType] = useState('expense') // 'expense' or 'income'
  const [category, setCategory] = useState('')

  const fetchData = useCallback(async () => {
    setLoading(true)
    const { data: { user } } = await supabase.auth.getUser()
    if (user) {
      // Fetch all data in parallel
      const [profileRes, accountRes, budgetRes, transactionRes, recurringRes, savingsGoalsRes, categoryRes] = await Promise.all([
          supabase.from('profiles').select('*').eq('id', user.id).single(),
          supabase.from('accounts').select('*').eq('user_id', user.id),
          supabase.from('budgets').select('*').eq('user_id', user.id),
          supabase.from('transactions').select('*, accounts(name)', { count: 'exact' }).eq('user_id', user.id).order('created_at', { ascending: false }),
          supabase.from('recurring_transactions').select('*').eq('user_id', user.id),
          supabase.from('savings_goals').select('*').eq('user_id', user.id),
          supabase.from('categories').select('*').eq('user_id', user.id),
      ]);
      
      // Process profile
      if (profileRes.error) console.error('Error fetching profile:', profileRes.error)
      else setProfile(profileRes.data)

      // Process accounts
      if (accountRes.error) console.error('Error fetching accounts:', accountRes.error)
      else setAccounts(accountRes.data || [])
      
      // Process custom categories
      if (categoryRes.error) console.error('Error fetching categories:', categoryRes.error)
      else setCustomCategories(categoryRes.data || [])
      
      // Process recurring transactions
      if (recurringRes.error) console.error('Error fetching recurring transactions:', recurringRes.error)
      else setRecurringTransactions(recurringRes.data || [])
      
      // Process savings goals
      if (savingsGoalsRes.error) console.error('Error fetching savings goals:', savingsGoalsRes.error)
      else setSavingsGoals(savingsGoalsRes.data || [])

      // Process transactions for charts (unpaginated)
      const allTransactions = transactionRes.data as Transaction[] || [];
      
      // Apply filters to get the data for charts
      let filteredForCharts = allTransactions;
      if (filterAccount !== 'all') {
        filteredForCharts = filteredForCharts.filter(tx => tx.account_id === filterAccount);
      }
      if (filterCategory.trim() !== '') {
        filteredForCharts = filteredForCharts.filter(tx => tx.category?.toLowerCase().includes(filterCategory.trim().toLowerCase()));
      }
      if (filterDate) {
        const selectedDate = format(filterDate, 'yyyy-MM-dd');
        filteredForCharts = filteredForCharts.filter(tx => format(new Date(tx.created_at), 'yyyy-MM-dd') === selectedDate);
      }
      setTransactionsForCharts(filteredForCharts);


      // Process budgets and calculate spending
      if (budgetRes.error) {
        console.error('Error fetching budgets:', budgetRes.error)
      } else {
        const budgetsWithSpending = (budgetRes.data || []).map(budget => {
            const budgetStart = new Date(budget.start_date);
            const budgetEnd = new Date(budget.end_date);
            const spent = allTransactions
                .filter(tx =>
                    tx.amount < 0 &&
                    tx.category === budget.category &&
                    new Date(tx.created_at) >= budgetStart &&
                    new Date(tx.created_at) <= budgetEnd
                )
                .reduce((sum, tx) => sum + Math.abs(tx.amount), 0);
            return { ...budget, spent };
        });
        setBudgets(budgetsWithSpending);
      }

      // Apply pagination to the filtered data for the table
      setTotalTransactions(filteredForCharts.length);
      const from = currentPage * RECORDS_PER_PAGE;
      const to = from + RECORDS_PER_PAGE;
      setTransactionsForTable(filteredForCharts.slice(from, to));
    }
    setLoading(false)
  }, [supabase, filterAccount, filterCategory, filterDate, currentPage])

  useEffect(() => {
    fetchData()
  }, [fetchData])
  
  const isPremium = useMemo(() => profile?.subscription_status === 'active', [profile]);
  
  const allExpenseCategories = useMemo(() => [
    ...defaultExpenseCategories, 
    ...customCategories.filter(c => c.type === 'expense').map(c => c.name)
  ], [customCategories]);

  const allIncomeCategories = useMemo(() => [
    ...defaultIncomeCategories, 
    ...customCategories.filter(c => c.type === 'income').map(c => c.name)
  ], [customCategories]);

  // Process data for charts using the complete dataset
  const chartData = useMemo(() => {
    const dailyData = transactionsForCharts.reduce((acc, tx) => {
      const date = new Date(tx.created_at).toLocaleDateString();
      if (!acc[date]) {
        acc[date] = { date, ingresos: 0, gastos: 0 };
      }
      if (tx.amount > 0) {
        acc[date].ingresos += tx.amount;
      } else {
        acc[date].gastos += Math.abs(tx.amount);
      }
      return acc;
    }, {} as Record<string, { date: string; ingresos: number; gastos: number }>);

    const lineChartData = Object.values(dailyData)
      .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

    const expenses = transactionsForCharts.filter(tx => tx.amount < 0);
    const categoryExpenses = expenses.reduce((acc, tx) => {
      const category = tx.category || 'Sin Categoría';
      if (!acc[category]) {
        acc[category] = 0;
      }
      acc[category] += Math.abs(tx.amount);
      return acc;
    }, {} as Record<string, number>);

    const pieChartData = Object.entries(categoryExpenses).map(([name, value]) => ({ name, value }));
    
    return { lineChartData, pieChartData };
  }, [transactionsForCharts]);
  
  const cashFlowData = useMemo(() => {
    const now = new Date();
    const start = startOfMonth(now);
    const end = endOfMonth(now);

    const monthlyTransactions = transactionsForCharts.filter(tx => {
        const txDate = new Date(tx.created_at);
        return txDate >= start && txDate <= end;
    });

    const income = monthlyTransactions
        .filter(tx => tx.amount > 0)
        .reduce((sum, tx) => sum + tx.amount, 0);

    const expenses = monthlyTransactions
        .filter(tx => tx.amount < 0)
        .reduce((sum, tx) => sum + Math.abs(tx.amount), 0);

    const netFlow = income - expenses;

    return { income, expenses, netFlow };
  }, [transactionsForCharts]);


  const handleLogout = async () => {
    await supabase.auth.signOut()
    router.push('/auth/login')
  }

  const handleCreateAccount = async () => {
    const { data: { user } } = await supabase.auth.getUser()
    if (!user || !newAccountName.trim()) return
    const { error } = await supabase.from('accounts').insert({ name: newAccountName, user_id: user.id })
    if (error) console.error('Error creating account:', error)
    else {
      await fetchData()
      setNewAccountName('')
      setIsAccountDialogOpen(false)
    }
  }
  
  const handleSaveBudget = async () => {
    const { data: { user } } = await supabase.auth.getUser();
    const budgetAmount = parseFloat(parseCurrency(newBudgetAmount));
    if (!user || !newBudgetCategory.trim() || isNaN(budgetAmount) || budgetAmount <= 0 || !budgetPeriod?.from || !budgetPeriod?.to) {
        alert("Por favor, completa todos los campos, incluyendo un período de tiempo válido.");
        return;
    }

    const budgetData = {
        user_id: user.id,
        category: newBudgetCategory.trim(),
        amount: budgetAmount,
        start_date: budgetPeriod.from.toISOString(),
        end_date: budgetPeriod.to.toISOString(),
    };

    if (budgetToEdit) {
        // Update existing budget
        const { error } = await supabase.from('budgets').update({ ...budgetData, category: budgetToEdit.category }).eq('id', budgetToEdit.id);
        if (error) {
            console.error('Error updating budget:', error);
            alert('Hubo un error al actualizar el presupuesto.');
        }
    } else {
        // Create new budget
        const { error } = await supabase.from('budgets').insert(budgetData);
        if (error) {
            console.error('Error creating budget:', error);
            alert('Hubo un error al crear el presupuesto.');
        }
    }
    
    await fetchData();
    setIsBudgetDialogOpen(false);
    setBudgetToEdit(null);
  };

  const handleDeleteBudget = async () => {
    if (!budgetToDelete) return;
    const { error } = await supabase.from('budgets').delete().eq('id', budgetToDelete.id);
    if (error) {
        console.error('Error deleting budget:', error);
        alert('Hubo un error al eliminar el presupuesto.');
    } else {
        await fetchData();
    }
    setBudgetToDelete(null);
  };

  const openBudgetDialog = (budget: Budget | null) => {
    if (budget) {
        setBudgetToEdit(budget);
        setNewBudgetCategory(budget.category);
        setNewBudgetAmount(budget.amount.toString());
        setBudgetPeriod({ from: new Date(budget.start_date), to: new Date(budget.end_date) });
    } else {
        setBudgetToEdit(null);
        setNewBudgetCategory('');
        setNewBudgetAmount('');
        setBudgetPeriod({ from: startOfMonth(new Date()), to: endOfMonth(new Date()) });
    }
    setIsBudgetDialogOpen(true);
  };
  
  const handleSaveGoal = async () => {
    const { data: { user } } = await supabase.auth.getUser();
    const goalAmount = parseFloat(parseCurrency(newGoalAmount));
    if (!user || !newGoalName.trim() || isNaN(goalAmount) || goalAmount <= 0) {
        alert("Por favor, ingresa un nombre y un monto válido.");
        return;
    }

    const goalData = {
        user_id: user.id,
        name: newGoalName.trim(),
        target_amount: goalAmount,
    };

    if (goalToEdit) {
        const { error } = await supabase.from('savings_goals').update({ name: goalData.name, target_amount: goalData.target_amount }).eq('id', goalToEdit.id);
        if (error) alert('Error al actualizar la meta.');
    } else {
        const { error } = await supabase.from('savings_goals').insert(goalData);
        if (error) alert('Error al crear la meta.');
    }
    
    await fetchData();
    setIsGoalDialogOpen(false);
    setGoalToEdit(null);
  };

  const handleAddSavings = async () => {
    if (!goalToSaveFor) return;
    const savedAmount = parseFloat(parseCurrency(savingsAmount));
    if (isNaN(savedAmount) || savedAmount <= 0) {
        alert("Ingresa un monto válido.");
        return;
    }

    const newCurrentAmount = goalToSaveFor.current_amount + savedAmount;
    const { error } = await supabase
        .from('savings_goals')
        .update({ current_amount: newCurrentAmount })
        .eq('id', goalToSaveFor.id);

    if (error) alert("Error al añadir ahorro.");
    else await fetchData();

    setIsAddSavingsDialogOpen(false);
    setGoalToSaveFor(null);
    setSavingsAmount('');
  };

  const openGoalDialog = (goal: SavingsGoal | null) => {
    if (goal) {
        setGoalToEdit(goal);
        setNewGoalName(goal.name);
        setNewGoalAmount(goal.target_amount.toString());
    } else {
        setGoalToEdit(null);
        setNewGoalName('');
        setNewGoalAmount('');
    }
    setIsGoalDialogOpen(true);
  };

  const openAddSavingsDialog = (goal: SavingsGoal) => {
    setGoalToSaveFor(goal);
    setIsAddSavingsDialogOpen(true);
  };

  const handleAddTransaction = async () => {
    const { data: { user } } = await supabase.auth.getUser();
    const transactionAmount = parseFloat(parseCurrency(amount));
    if (!user || !selectedAccount || isNaN(transactionAmount) || transactionAmount === 0) {
      alert("Por favor, ingresa un monto válido.");
      return;
    }
  
    const finalAmount = type === 'expense' ? -transactionAmount : transactionAmount;
  
    const { error } = await supabase.rpc('create_transaction_and_update_balance', {
      p_user_id: user.id,
      p_account_id: selectedAccount.id,
      p_amount: finalAmount,
      p_category: category || null,
    });
  
    if (error) {
      console.error('Error creating transaction:', error);
      alert('Hubo un error al registrar la transacción.');
      return;
    }
  
    await fetchData();
  
    // Reset form and close dialog
    setIsTransactionDialogOpen(false);
    setAmount('');
    setCategory('');
    setType('expense');
    setSelectedAccount(null);
  };

  const handleEditTransaction = async () => {
    if (!transactionToEdit) return;
  
    const { data: { user } } = await supabase.auth.getUser();
    const newAmount = parseFloat(parseCurrency(amount));
  
    if (!user || isNaN(newAmount) || newAmount === 0) {
      alert("Por favor, ingresa un monto válido.");
      return;
    }
  
    const oldAmount = transactionToEdit.amount;
    const finalNewAmount = type === 'expense' ? -newAmount : newAmount;
    const amountDifference = finalNewAmount - oldAmount;
  
    // 1. Update the transaction details
    const { error: updateError } = await supabase
      .from('transactions')
      .update({
        amount: finalNewAmount,
        category: category,
      })
      .eq('id', transactionToEdit.id);
  
    if (updateError) {
      console.error('Error updating transaction:', updateError);
      return;
    }
  
    // 2. Adjust the account balance with the difference
    const { error: balanceError } = await supabase.rpc('create_transaction_and_update_balance', {
        p_user_id: user.id,
        p_account_id: transactionToEdit.account_id,
        p_amount: amountDifference,
        p_category: category || null,
    });

    if (balanceError) {
        console.error('Error adjusting balance:', balanceError);
        return;
    }
  
    await fetchData();
    setIsEditDialogOpen(false);
    setTransactionToEdit(null);
  };

  const handleDeleteTransaction = async () => {
    if (!transactionToDelete) return;
  
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
  
    const { error } = await supabase.rpc('delete_transaction_and_update_balance', {
      p_transaction_id: transactionToDelete.id,
      p_user_id: user.id,
    });
  
    if (error) {
      console.error('Error deleting transaction:', error);
      alert('Hubo un error al eliminar la transacción.');
    } else {
      await fetchData();
    }
  
    setTransactionToDelete(null);
  };
  
  const handleSaveRecurring = async () => {
    const { data: { user } } = await supabase.auth.getUser();
    const recurringAmount = parseFloat(parseCurrency(recurringData.amount));

    if (!user || !recurringData.description || isNaN(recurringAmount) || recurringAmount <= 0 || !recurringData.category || !recurringData.account_id) {
        alert("Por favor, completa todos los campos.");
        return;
    }

    const finalAmount = recurringData.type === 'expense' ? -recurringAmount : recurringAmount;

    const dataToSave = {
        user_id: user.id,
        account_id: recurringData.account_id,
        description: recurringData.description,
        amount: finalAmount,
        category: recurringData.category,
        frequency: recurringData.frequency,
        start_date: recurringData.start_date.toISOString(),
        next_due_date: recurringData.start_date.toISOString(),
    };

    if (recurringToEdit) {
        const { error } = await supabase.from('recurring_transactions').update(dataToSave).eq('id', recurringToEdit.id);
        if (error) console.error("Error updating recurring tx:", error);
    } else {
        const { error } = await supabase.from('recurring_transactions').insert(dataToSave);
        if (error) console.error("Error creating recurring tx:", error);
    }

    await fetchData();
    setIsRecurringDialogOpen(false);
    setRecurringToEdit(null);
  };
  
  const handleDeleteRecurring = async () => {
      if (!recurringToDelete) return;
      const { error } = await supabase.from('recurring_transactions').delete().eq('id', recurringToDelete.id);
      if (error) console.error("Error deleting recurring tx:", error);
      else await fetchData();
      setRecurringToDelete(null);
  }
  
  const handleSaveCategory = async () => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user || !newCategoryName.trim()) {
        alert("Por favor, ingresa un nombre para la categoría.");
        return;
    }

    const dataToSave = {
        user_id: user.id,
        name: newCategoryName.trim(),
        type: newCategoryType,
    };

    if (categoryToEdit) {
        const { error } = await supabase.from('categories').update({ name: dataToSave.name }).eq('id', categoryToEdit.id);
        if (error) alert("Error al actualizar la categoría.");
    } else {
        const { error } = await supabase.from('categories').insert(dataToSave);
        if (error) alert("Error al crear la categoría. Puede que ya exista.");
    }

    await fetchData();
    setIsCategoryDialogOpen(false);
    setCategoryToEdit(null);
  };

  const handleDeleteCategory = async (categoryId: string) => {
    const { error } = await supabase.from('categories').delete().eq('id', categoryId);
    if (error) alert("Error al eliminar la categoría.");
    else await fetchData();
  };
  
  const handleExportCSV = () => {
    if (!isPremium) {
        alert("Esta es una funcionalidad Premium. ¡Actualiza tu cuenta para exportar tus datos!");
        router.push('/account');
        return;
    }
    
    if (transactionsForCharts.length === 0) {
      alert("No hay movimientos para exportar.");
      return;
    }

    const dataToExport = transactionsForCharts.map(tx => ({
      Fecha: format(new Date(tx.created_at), 'yyyy-MM-dd'),
      Cuenta: tx.accounts?.name || 'N/A',
      Categoria: tx.category || 'Sin Categoría',
      Monto: tx.amount
    }));

    const csv = Papa.unparse(dataToExport);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    link.setAttribute('href', url);
    link.setAttribute('download', `movimientos-${format(new Date(), 'yyyy-MM-dd')}.csv`);
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const openCategoryDialog = (cat: CustomCategory | null) => {
    if (cat) {
        setCategoryToEdit(cat);
        setNewCategoryName(cat.name);
        setNewCategoryType(cat.type);
    } else {
        setCategoryToEdit(null);
        setNewCategoryName('');
        setNewCategoryType('expense');
    }
    setIsCategoryDialogOpen(true);
  };

  const openRecurringDialog = (recTx: RecurringTransaction | null) => {
      if (recTx) {
          setRecurringToEdit(recTx);
          setRecurringData({
              description: recTx.description,
              amount: Math.abs(recTx.amount).toString(),
              type: recTx.amount < 0 ? 'expense' : 'income',
              category: recTx.category,
              account_id: recTx.account_id,
              frequency: recTx.frequency,
              start_date: new Date(recTx.start_date),
          });
      } else {
          setRecurringToEdit(null);
          setRecurringData({
              description: '',
              amount: '',
              type: 'expense',
              category: '',
              account_id: '',
              frequency: 'monthly',
              start_date: new Date(),
          });
      }
      setIsRecurringDialogOpen(true);
  };

  const openEditDialog = (transaction: Transaction) => {
    setTransactionToEdit(transaction);
    setAmount(Math.abs(transaction.amount).toString());
    setType(transaction.amount < 0 ? 'expense' : 'income');
    setCategory(transaction.category || '');
    setIsEditDialogOpen(true);
  };

  const openTransactionDialog = (account: Account) => {
    setSelectedAccount(account)
    setIsTransactionDialogOpen(true)
  }
  
  const totalPages = Math.ceil(totalTransactions / RECORDS_PER_PAGE);
  
  const handleCurrencyChange = (setter: (value: string) => void) => (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value;
    const parsed = parseCurrency(value);
    if (/^\d*\.?\d{0,2}$/.test(parsed) || parsed === '') {
        setter(parsed);
    }
  };

  return (
    <div className="flex min-h-screen w-full flex-col bg-background lg:h-screen">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-4 border-b bg-background px-4 sm:px-8">
            <h1 className="text-2xl sm:text-3xl font-bold">Dashboard</h1>
            <div className="ml-auto flex items-center gap-2">
                <Button variant="secondary" onClick={() => router.push('/account')}>Mi Cuenta</Button>
                <ThemeToggle />
                <Button variant="outline" onClick={handleLogout}>Cerrar Sesión</Button>
            </div>
        </header>
        <main className="flex flex-1 flex-col lg:flex-row gap-8 p-4 sm:p-8 lg:overflow-hidden">
            <div className="w-full flex-shrink-0 space-y-8 lg:w-[350px] xl:w-[400px] lg:overflow-y-auto">
                {/* Accounts Section */}
                <Card>
                    <CardHeader className="flex flex-row items-center justify-between">
                        <CardTitle>Mis Cuentas</CardTitle>
                        {(isPremium || accounts.length < 1) && (
                            <Dialog open={isAccountDialogOpen} onOpenChange={setIsAccountDialogOpen}>
                                <DialogTrigger asChild><Button size="sm" variant="ghost" className="gap-1"><PlusCircle className="h-3.5 w-3.5" />Crear Cuenta</Button></DialogTrigger>
                                <DialogContent className="sm:max-w-[425px]">
                                    <DialogHeader><DialogTitle>Crear nueva cuenta</DialogTitle><DialogDescription>Dale un nombre a tu nueva bolsa de dinero.</DialogDescription></DialogHeader>
                                    <div className="grid gap-4 py-4"><div className="grid grid-cols-4 items-center gap-4"><Label htmlFor="name" className="text-right">Nombre</Label><Input id="name" value={newAccountName} onChange={(e) => setNewAccountName(e.target.value)} className="col-span-3" /></div></div>
                                    <DialogFooter><Button type="submit" onClick={handleCreateAccount}>Guardar</Button></DialogFooter>
                                </DialogContent>
                            </Dialog>
                        )}
                    </CardHeader>
                    <CardContent className="grid gap-4">
                        {accounts.map((account) => (
                            <div key={account.id} className="p-4 border rounded-lg flex flex-col justify-between">
                                <div className="flex justify-between items-center mb-2">
                                    <h3 className="font-semibold text-lg">{account.name}</h3>
                                    <Button size="sm" onClick={() => openTransactionDialog(account)}>Añadir</Button>
                                </div>
                                <p className="text-3xl font-bold">${account.balance.toLocaleString('en-US')}</p>
                            </div>
                        ))}
                    </CardContent>
                </Card>
                {/* Cash Flow Card */}
                <Card>
                    <CardHeader>
                        <CardTitle>Flujo de Efectivo del Mes</CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-4">
                        <div className="flex justify-between items-center">
                            <span className="text-muted-foreground">Ingresos</span>
                            <span className="font-semibold text-green-600">${cashFlowData.income.toLocaleString('en-US')}</span>
                        </div>
                        <div className="flex justify-between items-center">
                            <span className="text-muted-foreground">Gastos</span>
                            <span className="font-semibold text-red-600">${cashFlowData.expenses.toLocaleString('en-US')}</span>
                        </div>
                        <div className="flex justify-between items-center border-t pt-4">
                            <span className="font-bold">Flujo Neto</span>
                            <span className={`font-bold text-lg ${cashFlowData.netFlow >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                                ${cashFlowData.netFlow.toLocaleString('en-US')}
                            </span>
                        </div>
                    </CardContent>
                </Card>
                {/* Budgets Section */}
                <Card>
                    <CardHeader className="flex flex-row items-center justify-between">
                        <CardTitle>Presupuestos</CardTitle>
                        {(isPremium || budgets.length < 1) && (
                            <Button size="sm" variant="ghost" className="gap-1" onClick={() => openBudgetDialog(null)}><PlusCircle className="h-3.5 w-3.5" />Crear</Button>
                        )}
                    </CardHeader>
                    <CardContent className="grid gap-4">
                        {budgets.length > 0 ? (
                            budgets.map(budget => {
                                const spent = budget.spent || 0;
                                const progress = (spent / budget.amount) * 100;
                                return (
                                    <div key={budget.id} className="p-4 border rounded-lg">
                                        <div className="flex justify-between items-start mb-2">
                                            <div>
                                                <h3 className="font-semibold">{budget.category}</h3>
                                                <p className="text-xs text-muted-foreground">
                                                    {format(new Date(budget.start_date), "dd/MM/yy")} - {format(new Date(budget.end_date), "dd/MM/yy")}
                                                </p>
                                            </div>
                                            <DropdownMenu>
                                                <DropdownMenuTrigger asChild><Button variant="ghost" className="h-8 w-8 p-0"><MoreHorizontal className="h-4 w-4" /></Button></DropdownMenuTrigger>
                                                <DropdownMenuContent align="end">
                                                    <DropdownMenuItem onClick={() => openBudgetDialog(budget)}>Editar</DropdownMenuItem>
                                                    <DropdownMenuItem className="text-red-600" onClick={() => setBudgetToDelete(budget)}>Eliminar</DropdownMenuItem>
                                                </DropdownMenuContent>
                                            </DropdownMenu>
                                        </div>
                                        <Progress value={progress} className="w-full" />
                                        <div className="flex justify-between text-xs text-muted-foreground mt-2">
                                            <span>${spent.toLocaleString()} gastados</span>
                                            <span>Restan: ${(budget.amount - spent).toLocaleString()}</span>
                                        </div>
                                    </div>
                                )
                            })
                        ) : (
                            <div className="text-center py-8 px-4"><p className="text-sm text-gray-500">No has creado presupuestos.</p></div>
                        )}
                    </CardContent>
                </Card>
                 {/* Recurring Transactions Section */}
                <Card>
                    <CardHeader className="flex flex-row items-center justify-between">
                        <CardTitle>Movimientos Recurrentes</CardTitle>
                        {(isPremium || recurringTransactions.length < 1) && (
                            <Button size="sm" variant="ghost" className="gap-1" onClick={() => openRecurringDialog(null)}><PlusCircle className="h-3.5 w-3.5" />Crear</Button>
                        )}
                    </CardHeader>
                    <CardContent className="grid gap-4">
                        {recurringTransactions.length > 0 ? (
                            recurringTransactions.map(recTx => (
                                <div key={recTx.id} className="p-4 border rounded-lg">
                                    <div className="flex justify-between items-start">
                                        <div>
                                            <h3 className="font-semibold">{recTx.description}</h3>
                                            <p className={`text-sm font-medium ${recTx.amount < 0 ? 'text-red-600' : 'text-green-600'}`}>
                                                ${Math.abs(recTx.amount).toLocaleString('en-US')}
                                            </p>
                                            <p className="text-xs text-muted-foreground">
                                                Próximo: {format(new Date(recTx.next_due_date), "dd/MM/yyyy")}
                                            </p>
                                        </div>
                                        <DropdownMenu>
                                            <DropdownMenuTrigger asChild><Button variant="ghost" className="h-8 w-8 p-0"><MoreHorizontal className="h-4 w-4" /></Button></DropdownMenuTrigger>
                                            <DropdownMenuContent align="end">
                                                <DropdownMenuItem onClick={() => openRecurringDialog(recTx)}>Editar</DropdownMenuItem>
                                                <DropdownMenuItem className="text-red-600" onClick={() => setRecurringToDelete(recTx)}>Eliminar</DropdownMenuItem>
                                            </DropdownMenuContent>
                                        </DropdownMenu>
                                    </div>
                                </div>
                            ))
                        ) : (
                            <div className="text-center py-8 px-4"><p className="text-sm text-gray-500">No has creado movimientos recurrentes.</p></div>
                        )}
                    </CardContent>
                </Card>
                {/* Savings Goals Section */}
                <Card>
                    <CardHeader className="flex flex-row items-center justify-between">
                        <CardTitle>Metas de Ahorro</CardTitle>
                        {(isPremium || savingsGoals.length < 1) && (
                            <Button size="sm" variant="ghost" className="gap-1" onClick={() => openGoalDialog(null)}><PlusCircle className="h-3.5 w-3.5" />Crear Meta</Button>
                        )}
                    </CardHeader>
                    <CardContent className="grid gap-4">
                        {savingsGoals.length > 0 ? (
                            savingsGoals.map(goal => {
                                const progress = (goal.current_amount / goal.target_amount) * 100;
                                return (
                                    <div key={goal.id} className="p-4 border rounded-lg">
                                        <div className="flex justify-between items-start mb-2">
                                            <h3 className="font-semibold">{goal.name}</h3>
                                            <DropdownMenu>
                                                <DropdownMenuTrigger asChild><Button variant="ghost" className="h-8 w-8 p-0"><MoreHorizontal className="h-4 w-4" /></Button></DropdownMenuTrigger>
                                                <DropdownMenuContent align="end">
                                                    <DropdownMenuItem onClick={() => openAddSavingsDialog(goal)}>Añadir Ahorro</DropdownMenuItem>
                                                    <DropdownMenuItem onClick={() => openGoalDialog(goal)}>Editar</DropdownMenuItem>
                                                </DropdownMenuContent>
                                            </DropdownMenu>
                                        </div>
                                        <Progress value={progress} className="w-full" />
                                        <div className="flex justify-between text-xs text-muted-foreground mt-2">
                                            <span>${goal.current_amount.toLocaleString()}</span>
                                            <span>Meta: ${goal.target_amount.toLocaleString()}</span>
                                        </div>
                                    </div>
                                )
                            })
                        ) : (
                             <div className="text-center py-8 px-4"><p className="text-sm text-gray-500">No has creado metas de ahorro.</p></div>
                        )}
                    </CardContent>
                </Card>
                {/* Manage Categories Section */}
                <Card>
                    <CardHeader className="flex flex-row items-center justify-between">
                        <CardTitle>Gestionar Categorías</CardTitle>
                        <Button size="sm" variant="ghost" className="gap-1" onClick={() => openCategoryDialog(null)}><PlusCircle className="h-3.5 w-3.5" />Crear</Button>
                    </CardHeader>
                    <CardContent className="grid gap-2">
                        {customCategories.length > 0 ? (
                            customCategories.map(cat => (
                                <div key={cat.id} className="flex items-center justify-between p-2 border rounded-lg">
                                    <span className={`text-sm font-medium ${cat.type === 'expense' ? 'text-red-600' : 'text-green-600'}`}>{cat.name}</span>
                                    <DropdownMenu>
                                        <DropdownMenuTrigger asChild><Button variant="ghost" className="h-8 w-8 p-0"><MoreHorizontal className="h-4 w-4" /></Button></DropdownMenuTrigger>
                                        <DropdownMenuContent align="end">
                                            <DropdownMenuItem onClick={() => openCategoryDialog(cat)}>Editar</DropdownMenuItem>
                                            <DropdownMenuItem className="text-red-600" onClick={() => handleDeleteCategory(cat.id)}>Eliminar</DropdownMenuItem>
                                        </DropdownMenuContent>
                                    </DropdownMenu>
                                </div>
                            ))
                        ) : (
                            <div className="text-center py-4"><p className="text-sm text-gray-500">No has creado categorías personalizadas.</p></div>
                        )}
                    </CardContent>
                </Card>
            </div>
            <div className="flex-1 space-y-8 lg:overflow-y-auto">
                {/* Visual Reports Section */}
                <div className="grid gap-4 sm:grid-cols-2">
                    <Card>
                        <CardHeader className="pb-2"><CardTitle>Gastos por Categoría</CardTitle></CardHeader>
                        <CardContent>
                            <ResponsiveContainer width="100%" height={250}>
                                {chartData.pieChartData.length > 0 ? (
                                    <PieChart>
                                    <Pie data={chartData.pieChartData} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={80} fill="#8884d8" label>
                                        {chartData.pieChartData.map((entry, index) => (
                                        <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                                        ))}
                                    </Pie>
                                    <Tooltip formatter={(value: number) => `$${value.toLocaleString()}`} />
                                    <Legend />
                                    </PieChart>
                                ) : <div className="flex h-[250px] w-full items-center justify-center"><p className="text-center text-sm text-gray-500">No hay datos de gastos para mostrar.</p></div>}
                            </ResponsiveContainer>
                        </CardContent>
                    </Card>
                    <Card>
                        <CardHeader className="pb-2"><CardTitle>Ingresos vs. Gastos</CardTitle></CardHeader>
                        <CardContent>
                            <ResponsiveContainer width="100%" height={250}>
                                {chartData.lineChartData.length > 0 ? (
                                <LineChart data={chartData.lineChartData}>
                                    <CartesianGrid strokeDasharray="3 3" />
                                    <XAxis dataKey="date" fontSize={12} />
                                    <YAxis fontSize={12} />
                                    <Tooltip formatter={(value: number) => `$${value.toLocaleString()}`} />
                                    <Legend />
                                    <Line type="monotone" dataKey="ingresos" stroke="#22c55e" activeDot={{ r: 8 }} name="Ingresos" />
                                    <Line type="monotone" dataKey="gastos" stroke="#ef4444" activeDot={{ r: 8 }} name="Gastos" />
                                </LineChart>
                                ) : <div className="flex h-[250px] w-full items-center justify-center"><p className="text-center text-sm text-gray-500">No hay datos para mostrar.</p></div>}
                            </ResponsiveContainer>
                        </CardContent>
                    </Card>
                </div>
                {/* Transactions Section */}
                <Card>
                    <CardHeader className="px-7 flex flex-row items-center justify-between">
                        <CardTitle>Movimientos Recientes</CardTitle>
                        <Button variant="outline" size="sm" className="gap-1" onClick={handleExportCSV}>
                            <Download className="h-3.5 w-3.5" />
                            Exportar a CSV
                        </Button>
                    </CardHeader>
                    <CardHeader className="px-7">
                        <div className="flex flex-col sm:flex-row gap-4 pt-4">
                            <div className="flex-1 space-y-1.5"><Label htmlFor="filter-account" className="text-xs">Cuenta</Label><Select value={filterAccount} onValueChange={setFilterAccount}><SelectTrigger id="filter-account" className="w-full"><SelectValue placeholder="Seleccionar cuenta" /></SelectTrigger><SelectContent><SelectItem value="all">Todas</SelectItem>{accounts.map(acc => <SelectItem key={acc.id} value={acc.id}>{acc.name}</SelectItem>)}</SelectContent></Select></div>
                            <div className="flex-1 space-y-1.5"><Label htmlFor="filter-category" className="text-xs">Categoría</Label><Input id="filter-category" placeholder="Ej: Comida" value={filterCategory} onChange={(e) => setFilterCategory(e.target.value)} /></div>
                            <div className="flex-1 space-y-1.5"><Label className="text-xs">Fecha</Label>
                            <Popover>
                                <PopoverTrigger asChild>
                                <Button variant={"outline"} className={cn("w-full justify-start text-left font-normal", !filterDate && "text-muted-foreground")}>
                                    <CalendarIcon className="mr-2 h-4 w-4" />
                                    {filterDate ? format(filterDate, "PPP") : <span>Seleccionar</span>}
                                </Button>
                                </PopoverTrigger>
                                <PopoverContent className="w-auto p-0"><Calendar mode="single" selected={filterDate} onSelect={setFilterDate} initialFocus /></PopoverContent>
                            </Popover>
                            </div>
                        </div>
                    </CardHeader>
                    <CardContent>
                        <Table>
                            <TableHeader><TableRow><TableHead>Fecha</TableHead><TableHead>Cuenta</TableHead><TableHead>Categoría</TableHead><TableHead className="text-right">Monto</TableHead><TableHead className="text-right">Acciones</TableHead></TableRow></TableHeader>
                            <TableBody>
                                {loading ? (<TableRow><TableCell colSpan={5} className="text-center h-24">Cargando movimientos...</TableCell></TableRow>) : transactionsForTable.length > 0 ? transactionsForTable.map((tx) => (
                                <TableRow key={tx.id}>
                                    <TableCell>{new Date(tx.created_at).toLocaleDateString()}</TableCell>
                                    <TableCell>{tx.accounts?.name || 'N/A'}</TableCell>
                                    <TableCell>
                                    <Badge variant="outline" className={cn('font-semibold', getCategoryColor(tx.category))}>
                                        {tx.category || 'Sin Categoría'}
                                    </Badge>
                                    </TableCell>
                                    <TableCell className={`text-right font-medium ${tx.amount < 0 ? 'text-red-600' : 'text-green-600'}`}>{tx.amount < 0 ? '-' : ''}${Math.abs(tx.amount).toLocaleString('en-US')}</TableCell>
                                    <TableCell className="text-right">
                                    <DropdownMenu>
                                        <DropdownMenuTrigger asChild>
                                        <Button variant="ghost" className="h-8 w-8 p-0">
                                            <span className="sr-only">Abrir menú</span>
                                            <MoreHorizontal className="h-4 w-4" />
                                        </Button>
                                        </DropdownMenuTrigger>
                                        <DropdownMenuContent align="end">
                                        <DropdownMenuLabel>Acciones</DropdownMenuLabel>
                                        <DropdownMenuItem onClick={() => openEditDialog(tx)}>Editar</DropdownMenuItem>
                                        <DropdownMenuItem className="text-red-600" onClick={() => setTransactionToDelete(tx)}>Eliminar</DropdownMenuItem>
                                        </DropdownMenuContent>
                                    </DropdownMenu>
                                    </TableCell>
                                </TableRow>
                                )) : (<TableRow><TableCell colSpan={5} className="text-center h-24">No se encontraron movimientos.</TableCell></TableRow>)}
                            </TableBody>
                        </Table>
                         {totalPages > 1 && (
                            <div className="flex items-center justify-end space-x-2 pt-4">
                            <span className="text-sm text-muted-foreground">
                                Página {currentPage + 1} de {totalPages}
                            </span>
                            <Button variant="outline" size="sm" onClick={() => setCurrentPage(prev => Math.max(0, prev - 1))} disabled={currentPage === 0}>Anterior</Button>
                            <Button variant="outline" size="sm" onClick={() => setCurrentPage(prev => Math.min(totalPages - 1, prev + 1))} disabled={currentPage + 1 >= totalPages}>Siguiente</Button>
                            </div>
                        )}
                    </CardContent>
                </Card>
            </div>
        </main>

        {/* Dialogs */}
        <Dialog open={isTransactionDialogOpen} onOpenChange={setIsTransactionDialogOpen}>
            <DialogContent className="sm:max-w-[425px]">
            <DialogHeader><DialogTitle>Añadir Movimiento a {selectedAccount?.name}</DialogTitle><DialogDescription>Registra un nuevo ingreso o gasto.</DialogDescription></DialogHeader>
            <div className="grid gap-4 py-4">
                <div className="grid grid-cols-4 items-center gap-4"><Label htmlFor="amount" className="text-right">Monto</Label><Input id="amount" type="text" value={formatCurrency(amount)} onChange={handleCurrencyChange(setAmount)} className="col-span-3" placeholder="0.00" /></div>
                <div className="grid grid-cols-4 items-center gap-4"><Label htmlFor="type" className="text-right">Tipo</Label><Select value={type} onValueChange={setType}><SelectTrigger className="col-span-3"><SelectValue placeholder="Selecciona un tipo" /></SelectTrigger><SelectContent><SelectItem value="expense">Gasto</SelectItem><SelectItem value="income">Ingreso</SelectItem></SelectContent></Select></div>
                <div className="grid grid-cols-4 items-center gap-4"><Label htmlFor="category" className="text-right">Categoría</Label>
                    <Select onValueChange={setCategory} value={category}>
                        <SelectTrigger className="col-span-3"><SelectValue placeholder="Seleccionar" /></SelectTrigger>
                        <SelectContent>
                            {type === 'expense' ? allExpenseCategories.map(c => <SelectItem key={c} value={c}>{c}</SelectItem>) : allIncomeCategories.map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}
                        </SelectContent>
                    </Select>
                </div>
            </div>
            <DialogFooter><Button type="submit" onClick={handleAddTransaction}>Guardar Movimiento</Button></DialogFooter>
            </DialogContent>
        </Dialog>
        
        <Dialog open={isEditDialogOpen} onOpenChange={setIsEditDialogOpen}>
            <DialogContent className="sm:max-w-[425px]">
            <DialogHeader><DialogTitle>Editar Movimiento</DialogTitle><DialogDescription>Modifica los detalles de esta transacción.</DialogDescription></DialogHeader>
            <div className="grid gap-4 py-4">
                <div className="grid grid-cols-4 items-center gap-4"><Label htmlFor="edit-amount" className="text-right">Monto</Label><Input id="edit-amount" type="text" value={formatCurrency(amount)} onChange={handleCurrencyChange(setAmount)} className="col-span-3" placeholder="0.00" /></div>
                <div className="grid grid-cols-4 items-center gap-4"><Label htmlFor="edit-type" className="text-right">Tipo</Label><Select value={type} onValueChange={setType}><SelectTrigger className="col-span-3"><SelectValue placeholder="Selecciona un tipo" /></SelectTrigger><SelectContent><SelectItem value="expense">Gasto</SelectItem><SelectItem value="income">Ingreso</SelectItem></SelectContent></Select></div>
                <div className="grid grid-cols-4 items-center gap-4"><Label htmlFor="edit-category" className="text-right">Categoría</Label>
                    <Select onValueChange={setCategory} value={category}>
                        <SelectTrigger className="col-span-3"><SelectValue placeholder="Seleccionar" /></SelectTrigger>
                        <SelectContent>
                            {type === 'expense' ? allExpenseCategories.map(c => <SelectItem key={c} value={c}>{c}</SelectItem>) : allIncomeCategories.map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}
                        </SelectContent>
                    </Select>
                </div>
            </div>
            <DialogFooter><Button type="submit" onClick={handleEditTransaction}>Guardar Cambios</Button></DialogFooter>
            </DialogContent>
        </Dialog>

        <AlertDialog open={!!transactionToDelete} onOpenChange={() => setTransactionToDelete(null)}>
            <AlertDialogContent>
            <AlertDialogHeader><AlertDialogTitle>¿Estás seguro?</AlertDialogTitle><AlertDialogDescription>Esta acción no se puede deshacer. Esto eliminará permanentemente la transacción y actualizará el saldo de tu cuenta.</AlertDialogDescription></AlertDialogHeader>
            <AlertDialogFooter>
                <AlertDialogCancel>Cancelar</AlertDialogCancel>
                <AlertDialogAction onClick={handleDeleteTransaction} className="bg-red-600 hover:bg-red-700">Eliminar</AlertDialogAction>
            </AlertDialogFooter>
            </AlertDialogContent>
        </AlertDialog>

        <Dialog open={isBudgetDialogOpen} onOpenChange={(isOpen) => { if (!isOpen) setBudgetToEdit(null); setIsBudgetDialogOpen(isOpen); }}>
            <DialogContent className="sm:max-w-[425px]">
                <DialogHeader><DialogTitle>{budgetToEdit ? 'Editar' : 'Nuevo'} Presupuesto</DialogTitle><DialogDescription>Establece un límite de gasto para una categoría este mes.</DialogDescription></DialogHeader>
                <div className="grid gap-4 py-4">
                    <div className="grid grid-cols-4 items-center gap-4"><Label htmlFor="budget-category" className="text-right">Categoría</Label>
                        <Select onValueChange={setNewBudgetCategory} value={newBudgetCategory} disabled={!!budgetToEdit}>
                            <SelectTrigger className="col-span-3"><SelectValue placeholder="Seleccionar" /></SelectTrigger>
                            <SelectContent>
                                {allExpenseCategories.map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}
                            </SelectContent>
                        </Select>
                    </div>
                    <div className="grid grid-cols-4 items-center gap-4"><Label htmlFor="budget-amount" className="text-right">Monto Límite</Label><Input id="budget-amount" type="text" value={formatCurrency(newBudgetAmount)} onChange={handleCurrencyChange(setNewBudgetAmount)} className="col-span-3" placeholder="Ej: 5,000" /></div>
                    <div className="grid grid-cols-4 items-center gap-4"><Label className="text-right">Período</Label>
                        <Popover>
                            <PopoverTrigger asChild>
                            <Button
                                id="date"
                                variant={"outline"}
                                className={cn(
                                "col-span-3 justify-start text-left font-normal",
                                !budgetPeriod && "text-muted-foreground"
                                )}
                            >
                                <CalendarIcon className="mr-2 h-4 w-4" />
                                {budgetPeriod?.from ? (
                                budgetPeriod.to ? (
                                    <>
                                    {format(budgetPeriod.from, "LLL dd, y")} -{" "}
                                    {format(budgetPeriod.to, "LLL dd, y")}
                                    </>
                                ) : (
                                    format(budgetPeriod.from, "LLL dd, y")
                                )
                                ) : (
                                <span>Selecciona un rango</span>
                                )}
                            </Button>
                            </PopoverTrigger>
                            <PopoverContent className="w-auto p-0" align="start">
                            <Calendar
                                initialFocus
                                mode="range"
                                defaultMonth={budgetPeriod?.from}
                                selected={budgetPeriod}
                                onSelect={setBudgetPeriod}
                                numberOfMonths={2}
                            />
                            </PopoverContent>
                        </Popover>
                    </div>
                </div>
                <DialogFooter><Button type="submit" onClick={handleSaveBudget}>Guardar</Button></DialogFooter>
            </DialogContent>
        </Dialog>

        <AlertDialog open={!!budgetToDelete} onOpenChange={() => setBudgetToDelete(null)}>
            <AlertDialogContent>
            <AlertDialogHeader><AlertDialogTitle>¿Eliminar Presupuesto?</AlertDialogTitle><AlertDialogDescription>Esta acción eliminará el presupuesto para la categoría "{budgetToDelete?.category}". No afectará a tus transacciones existentes.</AlertDialogDescription></AlertDialogHeader>
            <AlertDialogFooter>
                <AlertDialogCancel>Cancelar</AlertDialogCancel>
                <AlertDialogAction onClick={handleDeleteBudget} className="bg-red-600 hover:bg-red-700">Eliminar</AlertDialogAction>
            </AlertDialogFooter>
            </AlertDialogContent>
        </AlertDialog>

        <Dialog open={isRecurringDialogOpen} onOpenChange={(isOpen) => { if (!isOpen) setRecurringToEdit(null); setIsRecurringDialogOpen(isOpen); }}>
            <DialogContent className="sm:max-w-[425px]">
                <DialogHeader><DialogTitle>{recurringToEdit ? 'Editar' : 'Nuevo'} Movimiento Recurrente</DialogTitle><DialogDescription>Configura un gasto o ingreso automático.</DialogDescription></DialogHeader>
                <div className="grid gap-4 py-4">
                    <div className="grid grid-cols-4 items-center gap-4"><Label className="text-right">Descripción</Label><Input value={recurringData.description} onChange={(e) => setRecurringData({...recurringData, description: e.target.value})} className="col-span-3" placeholder="Ej: Renta, Netflix" /></div>
                    <div className="grid grid-cols-4 items-center gap-4"><Label className="text-right">Monto</Label><Input type="text" value={formatCurrency(recurringData.amount)} onChange={handleCurrencyChange((val) => setRecurringData({...recurringData, amount: val}))} className="col-span-3" placeholder="0.00" /></div>
                    <div className="grid grid-cols-4 items-center gap-4"><Label className="text-right">Tipo</Label><Select value={recurringData.type} onValueChange={(value) => setRecurringData({...recurringData, type: value as 'expense' | 'income', category: ''})}><SelectTrigger className="col-span-3"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="expense">Gasto</SelectItem><SelectItem value="income">Ingreso</SelectItem></SelectContent></Select></div>
                    <div className="grid grid-cols-4 items-center gap-4"><Label className="text-right">Categoría</Label>
                        <Select value={recurringData.category} onValueChange={(value) => setRecurringData({...recurringData, category: value})}>
                            <SelectTrigger className="col-span-3"><SelectValue placeholder="Seleccionar" /></SelectTrigger>
                            <SelectContent>
                                {recurringData.type === 'expense' ? allExpenseCategories.map(c => <SelectItem key={c} value={c}>{c}</SelectItem>) : allIncomeCategories.map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}
                            </SelectContent>
                        </Select>
                    </div>
                    <div className="grid grid-cols-4 items-center gap-4"><Label className="text-right">Cuenta</Label>
                        <Select value={recurringData.account_id} onValueChange={(value) => setRecurringData({...recurringData, account_id: value})}>
                            <SelectTrigger className="col-span-3"><SelectValue placeholder="Seleccionar" /></SelectTrigger>
                            <SelectContent>
                                {accounts.map(acc => <SelectItem key={acc.id} value={acc.id}>{acc.name}</SelectItem>)}
                            </SelectContent>
                        </Select>
                    </div>
                    <div className="grid grid-cols-4 items-center gap-4"><Label className="text-right">Frecuencia</Label>
                        <Select value={recurringData.frequency} onValueChange={(value) => setRecurringData({...recurringData, frequency: value as 'weekly' | 'monthly' | 'yearly'})}>
                            <SelectTrigger className="col-span-3"><SelectValue /></SelectTrigger>
                            <SelectContent>
                                <SelectItem value="weekly">Semanal</SelectItem>
                                <SelectItem value="monthly">Mensual</SelectItem>
                                <SelectItem value="yearly">Anual</SelectItem>
                            </SelectContent>
                        </Select>
                    </div>
                    <div className="grid grid-cols-4 items-center gap-4"><Label className="text-right">Inicia el</Label>
                        <Popover>
                            <PopoverTrigger asChild>
                            <Button variant={"outline"} className={cn("col-span-3 justify-start text-left font-normal")}>
                                <CalendarIcon className="mr-2 h-4 w-4" />
                                {format(recurringData.start_date, "PPP")}
                            </Button>
                            </PopoverTrigger>
                            <PopoverContent className="w-auto p-0" align="start">
                            <Calendar mode="single" selected={recurringData.start_date} onSelect={(date) => date && setRecurringData({...recurringData, start_date: date})} initialFocus />
                            </PopoverContent>
                        </Popover>
                    </div>
                </div>
                <DialogFooter><Button type="submit" onClick={handleSaveRecurring}>Guardar</Button></DialogFooter>
            </DialogContent>
        </Dialog>
        
        <AlertDialog open={!!recurringToDelete} onOpenChange={() => setRecurringToDelete(null)}>
            <AlertDialogContent>
            <AlertDialogHeader><AlertDialogTitle>¿Eliminar Movimiento Recurrente?</AlertDialogTitle><AlertDialogDescription>Esta acción eliminará permanentemente la plantilla para "{recurringToDelete?.description}". No afectará a las transacciones ya creadas.</AlertDialogDescription></AlertDialogHeader>
            <AlertDialogFooter>
                <AlertDialogCancel>Cancelar</AlertDialogCancel>
                <AlertDialogAction onClick={handleDeleteRecurring} className="bg-red-600 hover:bg-red-700">Eliminar</AlertDialogAction>
            </AlertDialogFooter>
            </AlertDialogContent>
        </AlertDialog>
        
        <Dialog open={isGoalDialogOpen} onOpenChange={(isOpen) => { if (!isOpen) setGoalToEdit(null); setIsGoalDialogOpen(isOpen); }}>
            <DialogContent className="sm:max-w-[425px]">
                <DialogHeader><DialogTitle>{goalToEdit ? 'Editar' : 'Nueva'} Meta de Ahorro</DialogTitle><DialogDescription>Define un objetivo y empieza a ahorrar.</DialogDescription></DialogHeader>
                <div className="grid gap-4 py-4">
                    <div className="grid grid-cols-4 items-center gap-4"><Label htmlFor="goal-name" className="text-right">Nombre</Label><Input id="goal-name" value={newGoalName} onChange={(e) => setNewGoalName(e.target.value)} className="col-span-3" placeholder="Ej: Viaje a la playa" /></div>
                    <div className="grid grid-cols-4 items-center gap-4"><Label htmlFor="goal-amount" className="text-right">Monto Objetivo</Label><Input id="goal-amount" type="text" value={formatCurrency(newGoalAmount)} onChange={handleCurrencyChange(setNewGoalAmount)} className="col-span-3" placeholder="Ej: 10,000" /></div>
                </div>
                <DialogFooter><Button type="submit" onClick={handleSaveGoal}>Guardar Meta</Button></DialogFooter>
            </DialogContent>
        </Dialog>

        <Dialog open={isAddSavingsDialogOpen} onOpenChange={setIsAddSavingsDialogOpen}>
            <DialogContent className="sm:max-w-[425px]">
                <DialogHeader><DialogTitle>Añadir Ahorro a "{goalToSaveFor?.name}"</DialogTitle><DialogDescription>Registra una nueva contribución a tu meta.</DialogDescription></DialogHeader>
                <div className="grid gap-4 py-4">
                    <div className="grid grid-cols-4 items-center gap-4"><Label htmlFor="savings-amount" className="text-right">Monto</Label><Input id="savings-amount" type="text" value={formatCurrency(savingsAmount)} onChange={handleCurrencyChange(setSavingsAmount)} className="col-span-3" placeholder="0.00" /></div>
                </div>
                <DialogFooter><Button type="submit" onClick={handleAddSavings}>Guardar Ahorro</Button></DialogFooter>
            </DialogContent>
        </Dialog>

        <Dialog open={isCategoryDialogOpen} onOpenChange={(isOpen) => { if (!isOpen) setCategoryToEdit(null); setIsCategoryDialogOpen(isOpen); }}>
            <DialogContent className="sm:max-w-[425px]">
                <DialogHeader><DialogTitle>{categoryToEdit ? 'Editar' : 'Nueva'} Categoría</DialogTitle></DialogHeader>
                <div className="grid gap-4 py-4">
                    <div className="grid grid-cols-4 items-center gap-4"><Label htmlFor="cat-name" className="text-right">Nombre</Label><Input id="cat-name" value={newCategoryName} onChange={(e) => setNewCategoryName(e.target.value)} className="col-span-3" placeholder="Ej: Mascotas" /></div>
                    <div className="grid grid-cols-4 items-center gap-4"><Label htmlFor="cat-type" className="text-right">Tipo</Label>
                        <Select value={newCategoryType} onValueChange={(value) => setNewCategoryType(value as 'expense' | 'income')} disabled={!!categoryToEdit}>
                            <SelectTrigger className="col-span-3"><SelectValue /></SelectTrigger>
                            <SelectContent>
                                <SelectItem value="expense">Gasto</SelectItem>
                                <SelectItem value="income">Ingreso</SelectItem>
                            </SelectContent>
                        </Select>
                    </div>
                </div>
                <DialogFooter><Button type="submit" onClick={handleSaveCategory}>Guardar</Button></DialogFooter>
            </DialogContent>
        </Dialog>

      </div>
  )
}
