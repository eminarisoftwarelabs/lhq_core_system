import { NAV_ITEMS } from './navigation'
import { NavigationItem } from './NavigationItem'

export function NavigationMenu({ isStaffLevel, onNavigate }) {
  const items = NAV_ITEMS.filter((item) => !item.staffOnly || isStaffLevel)

  return (
    <nav className="sidebar__nav" aria-label="Main navigation">
      <ul className="nav-list">
        {items.map((item, index) => {
          const startsGroup = item.group && item.group !== items[index - 1]?.group
          return [
            startsGroup && (
              <li key={`heading-${item.group}`} className="nav-heading" aria-hidden="true">
                {item.group}
              </li>
            ),
            <NavigationItem key={item.to} {...item} onNavigate={onNavigate} />,
          ]
        })}
      </ul>
    </nav>
  )
}
