import SwiftUI

/// A goal in the Money list.
struct GoalRow: View {
    var goal: Goal
    var body: some View {
        HStack(spacing: 12) {
            IconBadge(icon: goal.icon, color: goal.color)
            VStack(alignment: .leading, spacing: 5) {
                HStack(alignment: .firstTextBaseline, spacing: 8) { Text(goal.name).lineLimit(1); Spacer(minLength: 0); Text(goal.reached ? "Reached" : "\(goal.percent)%").foregroundStyle(Look.second) }
                Tube(whole: goal.target, spent: max(0, min(goal.saved, goal.target)), tint: Look.color(goal.color))
                Text("\(Money.inr(goal.saved)) of \(Money.inr(goal.target))").font(.subheadline).foregroundStyle(Look.second)
            }
        }
        .padding(.vertical, 2).contentShape(.rect).accessibilityElement(children: .combine)
    }
}

struct GoalSheet: View {
    @Environment(Store.self) private var store
    @Environment(Router.self) private var router
    @Environment(\.dismiss) private var dismiss
    var id: String
    @State private var adding = false
    @State private var taking = false
    var body: some View {
        if let goal = store.data.goals.first(where: { $0.id == id }) {
            let moves = goal.moves.stableSorted { $0.date != $1.date ? $0.date > $1.date : $0.createdAt > $1.createdAt }
            NavigationStack {
                List {
                    PlainSection {
                        VStack(alignment: .leading, spacing: 6) {
                            Text(goal.reached ? "Goal reached" : "\(Money.inr(goal.target - goal.saved)) to go").font(.subheadline.weight(.medium)).foregroundStyle(Look.second)
                            BigAmount(amount: goal.saved, danger: false)
                            Text("\(goal.percent)% of \(Money.inr(goal.target))").font(.subheadline).foregroundStyle(Look.second)
                            Tube(whole: goal.target, spent: max(0, min(goal.saved, goal.target)), tint: Look.color(goal.color)).padding(.top, 6)
                            HStack(spacing: 10) {
                                WideButton(title: "Add Money", symbol: "plus") { adding = true }
                                WideButton(title: "Withdraw", symbol: "minus") { taking = true }.disabled(goal.saved <= 0)
                            }
                            .padding(.top, 12)
                        }
                    }
                    if moves.isEmpty { Section { Text("Add money here whenever you put some aside. It isn't counted as spending, and no account changes.").font(.subheadline).foregroundStyle(Look.second) }.listRowBackground(Look.card) } else {
                        Section { ForEach(moves) { m in LabeledContent { Text("\(m.amount > 0 ? "+" : "")\(Money.inr(m.amount))").foregroundStyle(m.amount > 0 ? AnyShapeStyle(Look.good) : AnyShapeStyle(.primary)) } label: { Text(m.amount > 0 ? "Added" : "Withdrawn"); Text(Dates.day(m.date, today: store.today)) } } } header: { Text("Activity").foregroundStyle(Look.second) }.listRowBackground(Look.card)
                    }
                }
                .listSectionSpacing(.compact).kharchlyPage()
                .navigationTitle(goal.name).navigationBarTitleDisplayMode(.inline)
                .toolbar {
                    ToolbarItem(placement: .cancellationAction) { Button("Close", systemImage: "xmark") { dismiss() }.tint(.primary) }
                    ToolbarItem(placement: .primaryAction) { Button("Edit") { router.show(.goalForm(goal)) }.tint(.primary) }
                }
            }
            .sheet(isPresented: $adding) { AmountSheet(title: "Add Money", hint: "\(Money.inr(goal.saved)) saved so far.", start: 0) { $0 > 0 ? "Add \(Money.inr($0))" : "Enter an amount" } save: { change(goal, $0) } }
            .sheet(isPresented: $taking) { AmountSheet(title: "Withdraw", hint: "\(Money.inr(goal.saved)) saved so far.", start: 0, most: goal.saved, tooMuch: "Only \(Money.inr(goal.saved)) is saved") { $0 > 0 ? "Withdraw \(Money.inr($0))" : "Enter an amount" } save: { change(goal, -$0) } }
        }
    }
    private func change(_ goal: Goal, _ amount: Paise) { var g = goal; g.moves.append(store.move(amount)); store.save(g) }
}

struct GoalForm: View {
    @Environment(Store.self) private var store
    @Environment(\.dismiss) private var dismiss
    var goal: Goal?
    @State private var ready = false
    @State private var name = ""
    @State private var target = ""
    @State private var already = ""
    @State private var icon = "star"
    @State private var color = "blue"
    @State private var deleting = false
    var body: some View {
        let clean = name.trimmingCharacters(in: .whitespacesAndNewlines)
        NavigationStack {
            Form {
                Group {
                    Section {
                        TextField("Name", text: $name, prompt: Text("Name, such as New laptop")).accessibilityLabel("Name").onChange(of: name) { if name.count > 40 { name = String(name.prefix(40)) } }
                        AmountField(title: "Target", raw: $target)
                        if goal == nil { AmountField(title: "Already saved", raw: $already) }
                    }
                    LookPicker(icon: $icon, color: $color)
                    if goal != nil { Section { Button("Delete Goal", role: .destructive) { deleting = true } } }
                }
                .listRowBackground(Look.card)
            }
            .kharchlyPage().scrollDismissesKeyboard(.interactively)
            .navigationTitle(goal == nil ? "New Goal" : "Edit Goal").navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel", systemImage: "xmark") { dismiss() }.tint(.primary) }
                ToolbarItem(placement: .confirmationAction) { Button("Save", systemImage: "checkmark") { save(clean) }.disabled(clean.isEmpty || Money.paise(target) <= 0) }
            }
            .confirmationDialog("Delete \(goal?.name ?? "this goal")?", isPresented: $deleting, titleVisibility: .visible) { Button("Delete", role: .destructive) { if let goal { dismiss(); store.delete(goal) } } } message: { Text("Its progress and activity go with it.") }
        }
        .onAppear { if !ready { ready = true; if let goal { name = goal.name; target = Money.raw(goal.target); icon = goal.icon; color = goal.color } } }
    }
    private func save(_ name: String) {
        var g = goal ?? Goal(id: Store.newId(), name: "", target: 0, icon: "", color: "", createdAt: Store.stamp(), moves: [])
        g.name = name; g.target = Money.paise(target); g.icon = icon; g.color = color
        if goal == nil, Money.paise(already) > 0 { g.moves = [store.move(Money.paise(already))] }
        store.save(g); dismiss()
    }
}

/// An amount typed with the iPhone's own number pad, in a form.
struct AmountField: View {
    var title: String
    @Binding var raw: String
    var body: some View {
        HStack { Text(title); TextField(title, text: $raw, prompt: Text("₹0")).accessibilityLabel(title).keyboardType(.decimalPad).multilineTextAlignment(.trailing).onChange(of: raw) { raw = Money.clean(raw) } }
    }
}

/// The colour and icon of a category or a goal.
struct LookPicker: View {
    @Binding var icon: String
    @Binding var color: String
    static let colors = ["blue", "orange", "aqua", "yellow", "magenta", "green", "violet", "red"]
    var body: some View {
        Section("Colour") {
            HStack(spacing: 0) {
                ForEach(Self.colors, id: \.self) { c in
                    Button { color = c } label: { Circle().fill(Look.color(c)).frame(width: 28, height: 28).overlay { if c == color { Circle().strokeBorder(.primary, lineWidth: 2).frame(width: 37, height: 37) } }.frame(maxWidth: .infinity, minHeight: 44).contentShape(.rect) }
                        .buttonStyle(.plain).accessibilityLabel(c.capitalized).accessibilityAddTraits(c == color ? .isSelected : [])
                }
            }
        }
        Section("Icon") {
            LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 4), count: 6), spacing: 8) {
                ForEach(Look.icons, id: \.self) { i in
                    Button { icon = i } label: { Image(systemName: Look.symbol(i)).font(.title3).foregroundStyle(i == icon ? AnyShapeStyle(Look.page) : AnyShapeStyle(.primary)).frame(width: 44, height: 44).background(i == icon ? AnyShapeStyle(Look.color(color)) : AnyShapeStyle(Look.fill), in: .circle) }
                        .buttonStyle(.plain).accessibilityLabel(Look.names[i] ?? i).accessibilityAddTraits(i == icon ? .isSelected : [])
                }
            }
            .padding(.vertical, 6)
        }
    }
}

// ---------- categories ----------
struct CategoriesView: View {
    @Environment(Store.self) private var store
    @Environment(Router.self) private var router
    var body: some View {
        let month = Dates.month(store.today), limits = Budget.limits(store.data.categories, store.costs, in: month)
        List {
            Section {
                ForEach(store.data.activeCategories) { c in
                    let l = limits.first { $0.id == c.id }
                    Button { router.show(.category(c)) } label: {
                        HStack(spacing: 12) {
                            IconBadge(icon: c.icon, color: c.color)
                            VStack(alignment: .leading, spacing: 5) {
                                Text(c.name).lineLimit(1)
                                if let l { Tube(whole: l.limit, spent: l.spent, tint: l.state == .over ? Look.danger : l.state == .near ? Look.amber : Look.accent); Text("\(Money.inr(l.spent)) of \(Money.inr(l.limit))").font(.subheadline).foregroundStyle(Look.second) }
                            }
                            Spacer(minLength: 0)
                            Image(systemName: "chevron.right").font(.footnote.weight(.semibold)).foregroundStyle(.tertiary)
                        }
                        .contentShape(.rect).accessibilityElement(children: .combine)
                    }
                    .buttonStyle(.plain)
                }
                .onMove { from, to in var list = store.data.activeCategories; list.move(fromOffsets: from, toOffset: to); store.order(list) }
                Button("New Category", systemImage: "plus") { router.show(.category(nil)) }
            } footer: { Text("Tap a category to give it a monthly limit. Press and hold to move it.") }
            .listRowBackground(Look.card)
        }
        .kharchlyPage().navigationTitle("Categories").navigationBarTitleDisplayMode(.inline)
    }
}
struct CategoryForm: View {
    @Environment(Store.self) private var store
    @Environment(\.dismiss) private var dismiss
    var category: Category?
    /// Called with a new one, so Quick Add can choose it.
    var made: (String) -> Void = { _ in }
    @State private var ready = false
    @State private var name = ""
    @State private var icon = "pricetag"
    @State private var color = "blue"
    @State private var limit: Paise?
    @State private var limiting = false
    @State private var removing = false
    var body: some View {
        let clean = name.trimmingCharacters(in: .whitespacesAndNewlines), month = Dates.month(store.today), active = store.data.activeCategories
        let taken = active.contains { $0.id != category?.id && $0.name.lowercased() == clean.lowercased() }
        NavigationStack {
            Form {
                Group {
                    Section { TextField("Name", text: $name, prompt: Text("Name, such as Recharge")).accessibilityLabel("Name").onChange(of: name) { if name.count > 24 { name = String(name.prefix(24)) } } } footer: { if taken { Text("You already have a category called \(clean).").foregroundStyle(Look.danger) } }
                    Section { Button { limiting = true } label: { LabeledContent("Monthly limit", value: limit.map(Money.inr) ?? "None") }.foregroundStyle(.primary) } footer: { Text("Kharchly tells you when 80% is used, and when you go over.") }
                    LookPicker(icon: $icon, color: $color)
                    if category != nil && active.count > 1 { Section { Button("Remove Category", role: .destructive) { removing = true } } }
                }
                .listRowBackground(Look.card)
            }
            .kharchlyPage().scrollDismissesKeyboard(.interactively)
            .navigationTitle(category == nil ? "New Category" : "Edit Category").navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel", systemImage: "xmark") { dismiss() }.tint(.primary) }
                ToolbarItem(placement: .confirmationAction) { Button("Save", systemImage: "checkmark") { save(clean, month) }.disabled(clean.isEmpty || taken) }
            }
            .sheet(isPresented: $limiting) { AmountSheet(title: "Monthly Limit", hint: "Applies from \(Dates.monthName(month)) and repeats every month until you change it.", start: limit ?? 0, allowZero: limit != nil) { $0 > 0 ? "Set \(Money.inr($0))" : limit != nil ? "Remove Limit" : "Enter an amount" } save: { limit = $0 > 0 ? $0 : nil } }
            .confirmationDialog("Remove \(category?.name ?? "this category")?", isPresented: $removing, titleVisibility: .visible) { Button("Remove", role: .destructive) { if let category { dismiss(); store.remove(category) } } } message: { Text("Expenses already in it keep their category. You won't see it when adding new ones.") }
        }
        .onAppear {
            guard !ready else { return }
            ready = true
            if let category { name = category.name; icon = category.icon; color = category.color; limit = Budget.amount(category.limits, in: month) } else { color = LookPicker.colors.first { c in !active.contains { $0.color == c } } ?? "blue" }
        }
    }
    private func save(_ name: String, _ month: MonthKey) {
        var c = category ?? Category(id: Store.newId(), name: "", icon: "", color: "", order: 0, archived: false, limits: [])
        c.name = name; c.icon = icon; c.color = color
        if limit != Budget.amount(c.limits, in: month) { c.limits = Budget.setting(c.limits, from: month, to: limit ?? 0) }
        store.save(c)
        if category == nil { made(c.id) }
        dismiss()
    }
}
