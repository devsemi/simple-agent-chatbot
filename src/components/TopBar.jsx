import React from 'react'
import styles from './TopBar.module.css'

export default function TopBar({ conversation }) {
  return (
    <div className={styles.root}>
      {!conversation
        ? <span className={styles.empty}>No conversations</span>
        : <span className={styles.title}>{conversation.name}</span>
      }
    </div>
  )
}
